import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Ledger } from './src/ledger.mjs';
import { types, requireThat, Problem } from './src/contract.mjs';
import { root, base, dir, port, keys, equal } from './src/local.mjs';

const key = keys();
const store = new Ledger(join(dir, 'pulse.sqlite'));
const blocked = new Set((process.env.PULSE_DISABLED_TYPES || '').split(',').map((s) => s.trim()));
const supportedTypes = types.filter((t) => ['note.added', 'task.updated'].includes(t) || !blocked.has(t));
const streams = new Set();
const host = new URL(base).host;
const assets = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/modules.js': ['modules.js', 'text/javascript'],
  '/model.js': ['model.js', 'text/javascript'],
  '/icons.js': ['icons.js', 'text/javascript'],
  '/pulse.svg': ['pulse.svg', 'image/svg+xml'],
};
const okId = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$/;
const validKey = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,149}$/;
const common = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), display-capture=()',
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};
function json(res, value, status = 200) {
  res.writeHead(status, { ...common, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}
function authorize(token, ...choices) {
  requireThat(
    choices.some((t) => equal(token, t)),
    'Проверьте ссылку или права доступа.',
    403,
  );
}
async function readJson(req) {
  requireThat(
    req.headers['content-type']?.split(';')[0].trim() === 'application/json',
    'Ожидается application/json.',
    415,
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    requireThat(size <= 256 * 1024, 'Максимум 256 КиБ на событие.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new Problem(400, 'Ожидается объект JSON в UTF-8.');
  }
}
function feed(res, id, after) {
  res.writeHead(200, {
    ...common,
    'Content-Type': 'text/event-stream; charset=utf-8',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 1800\n\n');
  const subscription = {
    res,
    id,
    paused: false,
    pump() {
      if (subscription.paused || res.destroyed || res.writableEnded) return;
      for (;;) {
        const page = store.read(id, after, 64);
        if (!page.events.length) break;
        after = page.cursor;
        if (!res.write('id: ' + after + '\ndata: ' + JSON.stringify(page) + '\n\n')) {
          subscription.paused = true;
          res.once('drain', () => {
            subscription.paused = false;
            subscription.pump();
          });
          return;
        }
        if (!page.more) break;
      }
    },
  };
  streams.add(subscription);
  res.once('close', () => streams.delete(subscription));
  subscription.pump();
}
const heartbeat = setInterval(() => {
  for (const s of streams) if (!s.paused && !s.res.destroyed) s.res.write(': ping\n\n');
}, 15000).unref();

async function handle(req, res) {
  requireThat(req.headers.host === host, 'Неверный адрес локального сервиса.', 403);
  const u = new URL(req.url, base);
  requireThat(u.origin === base, 'Неверный адрес.', 403);
  const path = u.pathname,
    method = req.method;
  if (req.headers.origin)
    requireThat(req.headers.origin === base, 'Разрешён только локальный интерфейс.', 403);
  if (method === 'GET' && path === '/health')
    return json(res, { name: 'pulse', version: 1, instance: key.identity });
  if (method === 'GET' && (Object.hasOwn(assets, path) || /^\/s\/[a-zA-Z0-9-]+$/.test(path))) {
    const [file, type] = assets[path] || assets['/'];
    const content = await readFile(join(root, 'public', file));
    res.writeHead(200, { ...common, 'Content-Type': type + '; charset=utf-8' });
    return res.end(content);
  }
  const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1];
  if (method === 'POST' && path === '/v1/stop') {
    authorize(token, key.stop);
    json(res, { stopping: true });
    return setImmediate(shutdown);
  }
  const match = path.match(/^\/v1\/sessions\/([^/]+)\/(events|close|stream)$/);
  const sid = match?.[1] || null;
  if (sid) requireThat(okId.test(sid), 'Неверный ID сессии.');
  const action = match?.[2];
  if (
    method === 'GET' &&
    (path === '/v1/snapshot' || path === '/v1/live' || ['events', 'stream'].includes(action))
  ) {
    authorize(token, key.owner, ...(sid ? [key.view(sid)] : []));
    if (sid) requireThat(store.getSession.get(sid), 'Сессия не найдена.', 404);
    const after = String(req.headers['last-event-id'] ?? u.searchParams.get('after') ?? '0');
    requireThat(/^\d+$/.test(after) && Number.isSafeInteger(Number(after)), 'Неверный курсор.');
    if (path === '/v1/live' || action === 'stream') return feed(res, sid, Number(after));
    return json(res, { ...store.read(sid, Number(after)), supportedTypes });
  }
  if (method === 'POST' && (path === '/v1/sessions' || action === 'events' || action === 'close')) {
    const kind = sid ? (action === 'close' ? 'close' : 'report') : 'open';
    authorize(token, sid ? key.write(sid) : key.create);
    const retry = req.headers['idempotency-key'];
    requireThat(typeof retry === 'string' && validKey.test(retry), 'Задайте заголовок Idempotency-Key.');
    const body = await readJson(req);
    if (kind === 'report')
      requireThat(supportedTypes.includes(body?.type), 'Модуль недоступен. Можно отправить note.added.', 422);
    const { row, repeat, closed } = store.write(kind, sid, body, retry);
    const id = row.sessionId;
    const answer = { sessionId: id, seq: row.seq, receivedAt: row.receivedAt, repeat, closed };
    if (kind === 'open') {
      answer.viewUrl = base + '/s/' + id + '#' + key.view(id);
      answer.supportedTypes = supportedTypes;
      if (!closed) answer.writeToken = key.write(id);
    }
    json(res, answer, repeat ? 200 : 201);
    if (!repeat) for (const sub of streams) if (!sub.id || sub.id === id) sub.pump();
    return;
  }
  throw new Problem(404, 'Маршрут не найден.');
}
const server = createServer((req, res) =>
  handle(req, res).catch((e) => {
    if (res.headersSent) return res.destroy();
    if (!(e instanceof Problem)) console.error('Ошибка сервиса:', e.code || e.name);
    json(
      res,
      { error: e instanceof Problem ? e.message : 'Сервис не смог выполнить запрос.' },
      e.status || 500,
    );
  }),
);
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  clearInterval(heartbeat);
  for (const s of streams) s.res.end();
  server.close(() => {
    store.close();
  });
  server.closeIdleConnections();
}
server.on('error', (e) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? 'Порт занят. Проверьте уже запущенный Пульс или измените PULSE_PORT.'
      : e.message,
  );
  store.close();
  process.exitCode = 1;
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, shutdown);
server.listen(port, '127.0.0.1', () => console.log('Пульс · ' + base + ' · node pulse.mjs view'));
