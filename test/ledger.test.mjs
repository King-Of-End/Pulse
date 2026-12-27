import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ledger } from '../src/ledger.mjs';
import { validate } from '../src/contract.mjs';
import { collect, questionList } from '../public/model.js';
import { task, note } from './lab.mjs';

test('Схема принимает только явные отчёты и проверяет смысл связей', () => {
  for (const entry of [
    { type: 'session.opened', data: { title: 'Не через report' } },
    { type: 'session.closed', data: { reason: 'scope_ended' } },
    { ...note('Пример'), source: 'agent' },
    task('Идёт работа', 'running', { waitingFor: 'user' }),
    task('Нет адресата', 'waiting', { next: 'Ответьте' }),
    task('Нет вопроса', 'waiting', { waitingFor: 'user' }),
    task('Ошибка единиц', 'running', { progress: { unit: 'строк', completed: 99, total: 50 } }),
    {
      type: 'plan.revised',
      data: {
        reason: 'тест',
        tasks: [
          { id: 'a', title: '1', dependsOn: ['b'] },
          { id: 'b', title: '2', dependsOn: ['a'] },
        ],
      },
    },
    {
      type: 'plan.revised',
      data: { reason: 'тест', tasks: [{ id: 'a', title: '1', dependsOn: ['missing'] }] },
    },
    {
      type: 'architecture.snapshot',
      data: {
        description: 'связь',
        nodes: [{ id: 'a', label: 'компонент', stage: 'proposed' }],
        edges: [{ from: 'a', to: 'missing' }],
      },
    },
    { type: 'media.stream', data: { streamId: 'm', state: 'available', url: 'file:///example' } },
    { type: 'artifact.shared', data: { artifactId: 'q', name: 'test', path: 'any' } },
  ])
    assert.throws(
      () => validate('report', entry),
      (e) => e.status === 422,
    );
  validate('report', task('Счётчик без итога', 'running', { progress: { completed: 2, unit: 'проверки' } }));
  validate('report', { type: 'media.stream', data: { streamId: 'm', state: 'available' } });
  validate('report', task('Жду ответа', 'blocked', { waitingFor: 'user', next: 'Какое имя использовать?' }));
});
test('Заметка, проверка и пауза не меняют статус. Параллельные вопросы учитываются по задачам', () => {
  const db = new Ledger(':memory:');
  try {
    const id = db.write('open', null, { title: 'A' }, 'k').row.sessionId;
    let key = 0;
    const add = (r) => db.write('report', id, r, 'id' + key++);
    const state = { pos: null, read: {} };
    const current = () => collect(db.read(id).events, state);
    add(task('Задача A', 'waiting', { next: 'Уточните', waitingFor: 'user' }));
    add({ ...task('Задача B', 'waiting', { next: 'Уточните ещё', waitingFor: 'user' }), taskId: 'other' });
    add({ ...task('Жду', 'waiting', { next: 'Затем проверю', waitingFor: 'tool' }), taskId: 'build' });
    add(note('Все задачи выполнены'));
    add({
      type: 'check.reported',
      taskId: 'other',
      data: { name: 'Проверка', outcome: 'passed', summary: 'Готово' },
    });
    assert.equal(questionList(current()).length, 2);
    assert.equal(current()[0].status, 'user');
    add(task('Ответ получен', 'done'));
    assert.equal(questionList(current()).length, 1);
    add({ ...task('Продолжил', 'done'), taskId: 'other' });
    assert.equal(current()[0].status, 'waiting');
    db.write('close', id, { reason: 'user_request' }, 'bye');
    assert.equal(current()[0].status, 'closed');
    state.pos = 2;
    assert.equal(questionList(current()).length, 2);
  } finally {
    db.close();
  }
});
test('Последовательность и курсоры сохраняют события с одинаковыми именами задач в разных сессиях', () => {
  const db = new Ledger(':memory:');
  try {
    const a = db.write('open', null, { title: 'A' }, 'a').row.sessionId;
    const b = db.write('open', null, { title: 'B' }, 'b').row.sessionId;
    for (let i = 0; i < 300; i++) db.write('report', i % 2 ? a : b, task('Шаг ' + i), 'key' + i);
    const page = db.read(null, 0);
    assert(page.more);
    const all = [...page.events, ...db.read(null, page.cursor).events];
    assert.equal(all.length, 302);
    for (const id of [a, b]) {
      const short = db.read(id, 149);
      assert.equal(short.events.length, 2);
      assert.deepEqual(
        short.events.map((r) => r.seq),
        [150, 151],
      );
      assert(short.events.every((e) => e.sessionId === id));
    }
  } finally {
    db.close();
  }
});
