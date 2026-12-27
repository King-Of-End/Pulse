import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lab, note, task } from './lab.mjs';

test('HTTP · отдельные права, повторы, параллельная доставка, закрытие и перезапуск', async (t) => {
  const l = await lab();
  t.after(l.dispose);
  const a = await l.open('Первая', 'first'),
    b = await l.open('Вторая');
  const same = await l.open('Первая', 'first');
  assert.equal(same.sessionId, a.sessionId);
  assert.equal(same.viewToken, a.viewToken);
  assert.equal((await l.request('/v1/sessions', l.key.create, { title: 'Новая' }, 'first')).code, 409);
  assert.equal((await l.request('/v1/snapshot', a.viewToken)).code, 403);
  assert.equal((await l.request(b.path + '/events', a.viewToken)).code, 403);
  assert.equal((await l.request(a.path + '/events', a.viewToken, note('Отчёт'))).code, 403);
  assert.equal((await l.request(a.path + '/events', l.key.owner, note('Отчёт'))).code, 403);
  assert.equal((await l.request(a.path + '/events', a.sessionId, note('Отчёт'))).code, 403);
  assert.equal(
    (await l.request(a.path + '/events', a.viewToken, null, 'id', { Origin: 'https://example.org' })).code,
    403,
  );
  assert.equal((await l.push(a, task('Без причины', 'waiting'))).code, 422);
  const status = await l.push(a, task('Работаю'), 'k-status');
  const repeated = await l.push(a, task('Работаю'), 'k-status');
  assert.equal(status.seq, 2);
  assert.equal(repeated.seq, 2);
  assert(repeated.repeat);
  assert.equal((await l.push(a, task('Изменил'), 'k-status')).code, 409);
  const responses = await Promise.all(Array.from({ length: 12 }, (_, i) => l.push(a, note(String(i)))));
  assert.deepEqual(
    responses.map((r) => r.seq).sort((a, b) => a - b),
    Array.from({ length: 12 }, (_, i) => 3 + i),
  );
  assert.equal((await l.get(b)).events.length, 1);
  assert.equal((await l.request('/v1/snapshot', l.key.owner)).events.length, 15);
  const close = () => l.request(a.path + '/close', a.writeToken, { reason: 'user_request' }, 'bye');
  assert((await close()).closed);
  assert((await close()).repeat);
  assert.equal((await l.push(a, note('Нельзя после закрытия'))).code, 409);
  assert.equal((await l.get(a, 14)).events[0].event.type, 'session.closed');
  await l.stop();
  await l.start();
  assert.equal((await l.get(a)).events.length, 15);
  assert.equal((await l.get(b)).events.length, 1);
  assert.equal((await l.push(a, note('Попытка после перезапуска'))).code, 409);
  assert.equal((await l.push(b, task('Следующий шаг'))).seq, 2);
});
test('MCP · один процесс, разные чаты, нет подключения по умолчанию, нельзя писать после отключения', async (t) => {
  const l = await lab();
  t.after(l.dispose);
  const { client, call } = await l.mcp();
  try {
    assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
      'pulse_close',
      'pulse_open',
      'pulse_report',
    ]);
    assert((await call(null, 'open', { title: 'Нет привязки' })).isError);
    assert((await call('A', 'report', task('Молчу'))).isError);
    assert.equal((await l.request('/v1/snapshot', l.key.owner)).events.length, 0);
    const open = async (id) => (await call(id, 'open', { title: 'Одна и та же задача' })).structuredContent;
    const a = await open('A');
    assert(a.viewUrl);
    assert.equal(a.writeToken, undefined);
    assert((await call('B', 'report', task('Не мой чат'))).isError);
    const b = await open('B');
    assert.notEqual(a.sessionId, b.sessionId);
    assert.equal((await open('A')).sessionId, a.sessionId);
    await call('A', 'report', task('Работа первого агента'));
    await call('B', 'report', task('Работа второго агента'));
    const read = async (s) =>
      (await l.request('/v1/sessions/' + s.sessionId + '/events', new URL(s.viewUrl).hash.slice(1))).events;
    assert.equal((await read(a))[1].event.data.summary, 'Работа первого агента');
    assert.equal((await read(b))[1].event.data.summary, 'Работа второго агента');
    assert.equal((await call('A', 'close', { reason: 'user_request' })).structuredContent.closed, true);
    assert((await call('A', 'report', note('Позднее сообщение'))).isError);
    const next = await open('A');
    assert.notEqual(a.sessionId, next.sessionId);
    assert.equal((await read(next)).length, 1);
    assert.equal((await read(a)).length, 3);
    const second = await l.mcp();
    try {
      const answer = await second.call('B', 'report', task('Второй процесс', 'done'));
      assert.equal(answer.structuredContent.seq, 3);
      assert.equal(answer.structuredContent.sessionId, b.sessionId);
    } finally {
      await second.client.close();
    }
  } finally {
    await client.close();
  }
});
test('HTTP · выключение модуля сохраняет базовый протокол', async (t) => {
  const l = await lab({ disabled: 'architecture.snapshot,note.added,media.stream' });
  t.after(l.dispose);
  const s = await l.open('Проверка');
  assert(!s.supportedTypes.includes('architecture.snapshot'));
  assert(s.supportedTypes.includes('note.added'));
  assert.equal(
    (await l.push(s, { type: 'architecture.snapshot', data: { description: 'Схема' } })).code,
    422,
  );
  assert.equal((await l.push(s, note('Описание текстом'))).seq, 2);
  assert.equal((await l.push(s, task('В работе'))).seq, 3);
});
test('События SSE · дочитывание с номера, публикация в реальном времени и разные аудитории', async (t) => {
  const l = await lab();
  t.after(l.dispose);
  const a = await l.open('A'),
    b = await l.open('B');
  await l.push(a, note('Раннее сообщение'));
  const signal = AbortSignal.timeout(6000);
  const response = await fetch(l.origin + a.path + '/stream', {
    headers: { Authorization: 'Bearer ' + a.viewToken, 'Last-Event-ID': '1' },
    signal,
  });
  assert.equal(response.status, 200);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  async function next() {
    while (!buf.includes('data: ') || !buf.endsWith('\n\n')) {
      const part = await reader.read();
      assert(!part.done);
      buf += part.value;
    }
    const result = JSON.parse(
      buf
        .split('\n')
        .find((x) => x.startsWith('data: '))
        .slice(6),
    );
    buf = '';
    return result;
  }
  assert.equal((await next()).cursor, 2);
  await l.push(b, note('Сообщение другого чата'));
  await l.push(a, note('Следующая запись'));
  const r = await next();
  assert.equal(r.cursor, 3);
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].event.data.text, 'Следующая запись');
  await reader.cancel();
});
