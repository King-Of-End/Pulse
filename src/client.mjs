import { spawn } from 'node:child_process';
import { join } from 'node:path';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
  unlinkSync,
  statSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { keys, base, dir, root, derive } from './local.mjs';
import { validate, Problem, requireThat } from './contract.mjs';

export async function health() {
  let res;
  try {
    res = await fetch(base + '/health', { signal: AbortSignal.timeout(1200), redirect: 'error' });
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return false;
    throw new Error('Не удалось проверить локальный сервис на ' + base);
  }
  const status = await res.json().catch(() => ({}));
  requireThat(
    res.ok && status.name === 'pulse' && status.instance === keys().identity,
    'Этот порт занят другим сервисом. Проверьте PULSE_PORT и PULSE_HOME.',
    409,
  );
  return true;
}
let starting;
export async function ensureService() {
  if (await health()) return;
  if (!starting)
    starting = (async () => {
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([k]) =>
          /^(PATH|SYSTEMROOT|WINDIR|USERPROFILE|TEMP|TMP|HOME|LOCALAPPDATA|PULSE_PORT|PULSE_HOME|PULSE_DISABLED_TYPES)$/i.test(
            k,
          ),
        ),
      );
      const child = spawn(process.execPath, [join(root, 'server.mjs')], {
        cwd: root,
        env,
        detached: true,
        windowsHide: true,
        stdio: 'ignore',
      });
      let failed;
      child.once('error', (e) => {
        failed = e;
      });
      child.unref();
      for (let i = 0; i < 60; i++) {
        await sleep(100);
        if (failed) throw failed;
        if (await health()) return;
      }
      throw new Error('Пульс не запустился. Запустите node server.mjs для диагностики.');
    })().finally(() => {
      starting = undefined;
    });
  return starting;
}
async function post(path, token, retryKey, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'Idempotency-Key': retryKey,
    },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) throw new Problem(res.status, result.error);
  return result;
}
export async function stopService() {
  if (await health()) await post('/v1/stop', keys().stop, randomUUID(), {});
}
function atomicWrite(file, data) {
  const temp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(temp, JSON.stringify(data), { mode: 0o600, flag: 'wx' });
  renameSync(temp, file);
}
export function normalizeContext(meta) {
  const id = meta?.threadId;
  if (typeof id === 'string' && /^[a-zA-Z0-9._:-]{1,160}$/.test(id)) return 'thread:' + id;
  if (process.env.PULSE_CONTEXT && process.env.PULSE_CONTEXT.length <= 160)
    return 'private:' + process.env.PULSE_CONTEXT;
  throw new Problem(
    403,
    'Не передан идентификатор чата. В Codex используйте локальный pulse.mjs в этом чате. Для другого клиента выделите отдельный PULSE_CONTEXT для каждого диалога.',
  );
}
function lockedRead(ctx) {
  const key = keys();
  const folder = join(dir, 'bindings');
  mkdirSync(folder, { mode: 0o700, recursive: true });
  const file = join(folder, key.scope(ctx) + '.json'),
    lock = file + '.lock';
  try {
    if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 60000) unlinkSync(lock);
    writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  } catch {
    throw new Problem(409, 'Дождитесь предыдущей отправки в этом чате.');
  }
  return {
    key,
    read: () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}),
    save: (data) => atomicWrite(file, data),
    release: () => unlinkSync(lock),
  };
}
export async function invoke(kind, body, ctx) {
  requireThat(ctx && typeof ctx === 'string', 'Не выбрана привязка чата.');
  requireThat(['open', 'report', 'close'].includes(kind), 'Неизвестная операция.');
  validate(kind, body);
  const c = lockedRead(ctx);
  try {
    const b = c.read(),
      key = c.key;
    if (kind === 'open' && b.id && !b.closing) {
      await ensureService();
      const response = await post('/v1/sessions', key.create, b.openKey, b.openBody);
      const { writeToken, ...publicResult } = response;
      if (response.closed) {
        c.save({});
        throw new Problem(409, 'Сессия уже закрыта. Повторите подключение по новой просьбе пользователя.');
      }
      return { ...publicResult, alreadyOpen: true };
    }
    if (kind === 'close' && !b.id && b.closed) return { closed: true, repeat: true };
    if (kind !== 'open')
      requireThat(
        b.id,
        'Отправка выключена. Сначала нужна прямая просьба подключить Пульс в этом чате.',
        403,
      );
    if (b.closing && kind !== 'close')
      throw new Problem(409, 'Отправка выключена. Сначала повторите pulse_close.');
    const signature = derive(key.create, JSON.stringify([kind, body]));
    const retryKey = b.pending?.signature === signature ? b.pending.key : randomUUID();
    if (kind === 'close') b.closing = true;
    b.pending = { signature, key: retryKey };
    c.save(b);
    await ensureService();
    const url =
      kind === 'open' ? '/v1/sessions' : '/v1/sessions/' + b.id + (kind === 'close' ? '/close' : '/events');
    const auth = kind === 'open' ? key.create : key.write(b.id);
    let response;
    for (let i = 0; i < 2; i++) {
      try {
        response = await post(url, auth, retryKey, body);
        break;
      } catch (e) {
        if (e instanceof Problem || i) throw e;
        await sleep(200);
      }
    }
    if (kind === 'open' && response.closed) {
      c.save({ closed: true });
      throw new Problem(409, 'Прежняя сессия закрыта. Нужна новая просьба о подключении.');
    }
    if (kind === 'open') c.save({ id: response.sessionId, openKey: retryKey, openBody: body });
    else if (kind === 'close') c.save({ closed: true });
    else {
      delete b.pending;
      c.save(b);
    }
    const { writeToken, ...publicResult } = response;
    return publicResult;
  } finally {
    c.release();
  }
}
