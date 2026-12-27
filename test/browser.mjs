import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { lab, note, task } from './lab.mjs';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

const l = await lab();
let browser;
const errorList = [],
  shots = process.env.PULSE_SCREENSHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const expectSize = async (p, label) => {
  const issues = await p.evaluate(() => {
    const elements = [
      ...document.querySelectorAll(
        'button,main,section,header,nav,h2,p,dd,dt,.pw-chart,.pw-timebar,.pw-titleline,.pw-name,.pw-tabs,.pw-tools,.pw-report',
      ),
    ];
    const visible = (n) => !!n.getClientRects().length;
    const problems = elements
      .filter(visible)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left < -0.51 ||
          r.right > document.documentElement.clientWidth + 0.51 ||
          el.scrollWidth > el.clientWidth + 2
        );
      })
      .map((n) => n.className + ' / ' + n.textContent.slice(0, 24));
    if (document.documentElement.scrollWidth > window.innerWidth) problems.push('страница');
    return problems;
  });
  assert.deepEqual(issues, [], label + ' ' + JSON.stringify(issues.slice(0, 5)));
};
function wire(page) {
  page.setDefaultTimeout(7500);
  page.on('pageerror', (err) => errorList.push(err.message));
}
async function load(p, url) {
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.locator('.pw-connection[data-ok="yes"]').waitFor();
}
const take = (page, name) =>
  shots
    ? page.screenshot({ path: join(shots, name + '.png'), fullPage: true, animations: 'disabled' })
    : null;
const activate = (page, what, to) =>
  page
    .locator('button[data-do="' + what + '"]' + (to !== undefined ? '[data-to="' + to + '"]' : ''))
    .first()
    .click();
try {
  browser = await chromium.launch({ channel: process.env.PULSE_BROWSER || 'chrome', headless: true });
  const owner = l.origin + '/#' + l.key.owner;
  const waiting = await browser.newPage({ viewport: { width: 360, height: 800 } });
  wire(waiting);
  await load(waiting, owner);
  await waiting.getByText('Сессий пока нет').waitFor();
  await expectSize(waiting, 'нет сессий');
  const a = await l.open('Экспорт заказов'),
    b = await l.open('Каталог'),
    c = await l.open('Сборка приложения');
  const send = async (s, body) => {
    const r = await l.push(s, body);
    assert.equal(r.code, 201, r.error);
    return r;
  };
  await send(a, {
    type: 'plan.revised',
    data: {
      reason: 'Сначала подготовлю CSV.',
      tasks: [
        { id: 'one', title: 'Прочитать источник' },
        { id: 'same', title: 'Сохранить заказы', dependsOn: ['one'] },
      ],
    },
  });
  await send(a, { ...task('Готово', 'done'), taskId: 'one' });
  await send(
    a,
    task('Экспортирую заказы', 'running', {
      next: 'Сверю последние записи.',
      progress: { completed: 2, total: 10, unit: 'заказов' },
    }),
  );
  for (const stage of ['proposed', 'implemented']) {
    await send(a, {
      type: 'architecture.snapshot',
      data: {
        description: 'Сохраняю товары.',
        nodes: [
          { id: 'api', label: 'Источник', stage: 'implemented' },
          { id: 'filter', label: 'Фильтр', stage },
          { id: 'end', label: 'Результат', stage: 'implemented' },
        ],
        edges: [
          { from: 'api', to: 'filter', label: 'Данные' },
          { from: 'filter', to: 'end' },
        ],
      },
    });
  }
  await send(a, {
    type: 'artifact.shared',
    data: { name: 'orders.<пример>.csv', artifactId: 'f1', kind: 'file' },
  });
  await send(a, { type: 'media.stream', data: { streamId: 'preview', state: 'ended' } });
  await send(a, {
    type: 'check.reported',
    taskId: 'same',
    data: { name: 'Тест экспортера', outcome: 'passed', summary: 'Два заказа' },
  });
  for (let i = 1; i <= 5; i++) await send(a, note('Заметка ' + i));
  await send(
    b,
    task('Изображения отсутствуют', 'waiting', { next: 'Добавить заглушки?', waitingFor: 'user' }),
  );
  await send(b, {
    ...task('Нет описаний', 'waiting', { next: 'Скрыть товары?', waitingFor: 'user' }),
    taskId: 'products',
  });
  await send(c, task('Жду завершения сборки', 'waiting', { next: 'Запущу приложение.', waitingFor: 'tool' }));
  await waiting.locator('[data-do="question"]').waitFor();
  assert.equal(await waiting.locator('.pw-tile').count(), 3);
  assert.equal(await waiting.locator('.pw-inbox b').textContent(), '2');
  await waiting.close();

  for (const dimensions of [
    [320, 'dark'],
    [390, 'light'],
    [490, 'dark'],
    [680, 'light'],
    [830, 'dark'],
    [1024, 'light'],
    [1440, 'light'],
  ]) {
    const [width, colorScheme] = dimensions;
    const page = await browser.newPage({
      locale: 'ru-RU',
      viewport: { width, height: 960 },
      colorScheme,
      hasTouch: width < 550,
      reducedMotion: 'reduce',
    });
    try {
      wire(page);
      const click = (what, to) => activate(page, what, to);
      await load(page, owner);
      await click('view', 'grid');
      await expectSize(page, 'обзор ' + width);
      assert.equal(await page.locator('.pw-tile').first().getAttribute('data-to'), b.sessionId);
      await take(page, 'grid-' + width);
      await click('question');
      const q = await page.locator('.pw-q').textContent();
      await click('next-question');
      assert.notEqual(await page.locator('.pw-q').textContent(), q);
      await expectSize(page, 'вопросы ' + width);
      await click('view', 'grid');
      await click('session', a.sessionId);
      assert.equal(await page.locator('.pw-tabs button').count(), 6);
      await click('task', 'same');
      await expectSize(page, 'план ' + width);
      await take(page, 'tasks-' + width);
      await click('pane', 'map');
      await click('arch', '0');
      await click('node', 'filter');
      assert((await page.locator('.pw-nodeinfo').textContent()).includes('Предложен'));
      await expectSize(page, 'схема ' + width);
      await take(page, 'architecture-' + width);
      await click('pane', 'checks');
      assert((await page.locator('.pw-module').textContent()).includes('Два заказа'));
      await expectSize(page, 'проверки ' + width);
      await click('pane', 'files');
      await click('file', 'f1');
      assert((await page.locator('.pw-module').textContent()).includes('<пример>'));
      await expectSize(page, 'файлы ' + width);
      await click('pane', 'streams');
      assert.equal(await page.locator('video').count(), 0);
      await expectSize(page, 'медиа ' + width);
      await click('pane', 'log');
      await click('more');
      await expectSize(page, 'история ' + width);
      const count = await page.locator('.pw-event').count();
      await click('jump', String(3 + 2));
      await expectSize(page, 'перемотка ' + width);
      await page.locator('.pw-rail input').press('ArrowLeft');
      await click('back');
      assert.equal(await page.locator('.pw-event').count(), count);
      await click('only');
      await click('read');
      assert((await page.locator('.pw-module').textContent()).includes('просмотрены'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.pw-connection[data-ok="yes"]').waitFor();
      await click('view', 'grid');
      await click('session', a.sessionId);
      await click('pane', 'log');
      assert.equal(await page.locator('[data-do="read"]').count(), 0);
      await take(page, 'history-' + width);
      console.log(width, colorScheme, '✓');
    } finally {
      await page.close();
    }
  }
  const viewer = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'ru-RU' });
  wire(viewer);
  await load(viewer, a.viewUrl);
  assert(!viewer.url().includes('#'));
  assert.equal(await viewer.locator('.pw-inbox button').count(), 0);
  assert.equal(await viewer.locator('.pw-choice').count(), 1);
  await activate(viewer, 'pane', 'log');
  await activate(viewer, 'jump', '5');
  const snapshotText = await viewer.locator('.pw-report').innerText();
  await send(a, task('Новое событие во время перемотки'));
  await viewer.locator('.pw-rail input[max="14"]').waitFor();
  assert.equal(await viewer.locator('.pw-report').innerText(), snapshotText);
  await activate(viewer, 'end');
  await viewer.getByText('Новое событие во время перемотки').first().waitFor();
  await l.stop();
  await viewer.locator('.pw-connection[data-ok="no"]').waitFor();
  assert.equal(await viewer.locator('.pw-report').innerText(), 'Новое событие во время перемотки');
  await l.start();
  await send(a, task('Подключение восстановлено', 'done'));
  await viewer.locator('.pw-connection[data-ok="yes"]').waitFor({ timeout: 15000 });
  await viewer.getByText('Подключение восстановлено').first().waitFor();
  await l.request(a.path + '/close', a.writeToken, { reason: 'scope_ended' });
  await viewer.locator('.pw-when').waitFor();
  await viewer.reload({ waitUntil: 'domcontentloaded' });
  await viewer.locator('.pw-when').waitFor();
  await activate(viewer, 'pane', 'log');
  await activate(viewer, 'more');
  assert.equal(await viewer.locator('.pw-event').count(), 17);
  await viewer.close();
  assert.deepEqual(errorList, []);
  console.log('SSE, история, отключение и восстановление ✓');
} finally {
  await browser?.close();
  await l.dispose();
}
