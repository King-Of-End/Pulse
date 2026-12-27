import { ic } from './icons.js';
import { statusMap } from './model.js';
const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const simpleTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const fullTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const date = (r) => new Date(r.receivedAt).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
export const at = (r, full = false) => (full ? fullTime : simpleTime).format(new Date(r.receivedAt));
const nice = (n) => n.toLocaleString('ru-RU');
const plural = (n, few, some, many) =>
  n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? few : n % 10 >= 2 && n % 10 <= 4 ? some : many;
const attr = (k, v) => ' ' + k + '="' + esc(v) + '"';
const btn = (key, title, options = {}) =>
  '<button type="button" data-do="' +
  key +
  '"' +
  Object.entries(options)
    .map(([k, v]) => (v === null ? '' : attr(k, v)))
    .join('') +
  '>' +
  title +
  '</button>';
const go = (key, title, to, options = {}) => btn(key, title, { 'data-to': to, ...options });
const chev = '<span class="pw-chevron">' + ic('down') + '</span>';
const count = (n, news = false) => '<span class="pw-count' + (news ? ' news' : '') + '">' + n + '</span>';
const colorStyle = (s) => '--tone:var(--' + s.tone + ');--subject:var(--' + s.subject + ')';
export function components(feed, state) {
  const statusTag = (code) => {
    const [label, icon, tone] = statusMap[code];
    return (
      '<span class="pw-status' +
      (code === 'user' ? ' pw-alert' : '') +
      '" style="--tone:var(--' +
      tone +
      ')">' +
      ic(icon) +
      esc(label) +
      '</span>'
    );
  };
  const heroText = (s) =>
    s.closed
      ? s.latestNote?.d.kind === 'summary'
        ? s.latestNote.d.text
        : s.focus?.d.summary || 'Отчёты отключены.'
      : s.focus?.d.summary || s.latestNote?.d.text || s.goal || 'Агент открыл сессию.';
  const stamp = (r, label = 'Время отчёта') =>
    '<time datetime="' +
    esc(r.receivedAt) +
    '" aria-label="' +
    label +
    ' ' +
    at(r, true) +
    '">' +
    ic('clock') +
    at(r, true) +
    '</time>';
  function age(r) {
    const seconds =
      ((state.pos === null ? Date.now() : Date.parse(feed[state.pos].receivedAt)) -
        Date.parse(r.receivedAt)) /
      1000;
    return seconds < 10
      ? 'сейчас'
      : seconds < 60
        ? Math.floor(seconds) + ' с назад'
        : seconds < 3600
          ? Math.floor(seconds / 60) + ' мин назад'
          : seconds < 86400
            ? Math.floor(seconds / 3600) + ' ч назад'
            : date(r);
  }
  const heading = (s) =>
    '<div class="pw-titleline"><h2>' +
    esc(s.title) +
    '</h2><span class="pw-owner">' +
    ic('bot') +
    esc(s.agentLabel) +
    '</span></div>';
  function measure(d) {
    const p = d?.progress;
    if (!p) return '';
    const fraction = p.total ? Math.max(0, Math.min(1, p.completed / p.total)) : 0;
    const meter = p.total
      ? '<span class="pw-meter" aria-hidden="true"><i style="width:' + 100 * fraction + '%"></i></span>'
      : '';
    return (
      '<span class="pw-measure">' +
      meter +
      '<span><b>' +
      nice(p.completed) +
      '</b>' +
      (p.total ? ' из ' + nice(p.total) : '') +
      ' ' +
      esc(p.unit) +
      '</span></span>'
    );
  }
  function sidebar(list, s) {
    const choices = list
      .map((a) =>
        go(
          'session',
          '<span class="pw-choice-top">' +
            ic('bot') +
            esc(a.title) +
            '</span>' +
            '<span class="pw-caption"><span>' +
            esc(a.agentLabel) +
            '</span><time datetime="' +
            a.recent.receivedAt +
            '" aria-label="Последняя запись в ' +
            at(a.recent, true) +
            '">' +
            age(a.recent) +
            '</time></span>' +
            statusTag(a.status),
          a.id,
          { class: 'pw-choice', style: colorStyle(a), 'aria-pressed': a.id === s.id },
        ),
      )
      .join('');
    return (
      '<nav class="pw-side" aria-label="Выбрать сессию"><div class="pw-sectionname"><span>Сессии</span>' +
      count(list.length) +
      '</div>' +
      choices +
      '<div class="pw-sidefoot">' +
      ic('eye') +
      'Только просмотр</div></nav>'
    );
  }
  function grid(list) {
    const ordered = list.slice().sort((a, b) => Number(b.status === 'user') - Number(a.status === 'user'));
    const tiles = ordered
      .map((s) => {
        const d = s.focus?.d || {};
        const more =
          s.status === 'user'
            ? '<span class="pw-tilecall">' + esc(d.next) + '</span>'
            : s.closed
              ? ''
              : measure(d);
        return go(
          'session',
          '<span class="pw-choice-top">' +
            ic('bot') +
            esc(s.title) +
            ic('right') +
            '</span>' +
            '<span class="pw-capline">' +
            esc(s.agentLabel) +
            '</span><span class="pw-tiletext">' +
            esc(heroText(s)) +
            '</span>' +
            more +
            '<span class="pw-tinyhead">' +
            statusTag(s.status) +
            stamp(s.recent, 'Последняя запись в') +
            '</span>',
          s.id,
          { class: 'pw-tile', style: colorStyle(s) },
        );
      })
      .join('');
    return (
      '<section class="pw-gridwrap" aria-label="Обзор сессий"><div class="pw-titleline"><h2>Все сессии</h2><span class="pw-owner">' +
      list.length +
      ' ' +
      plural(list.length, 'чат', 'чата', 'чатов') +
      ' · местное время</span></div><div class="pw-grid">' +
      tiles +
      '</div></section>'
    );
  }
  function current(s) {
    const d = s.focus?.d || {};
    const extras =
      (d.next && s.status !== 'user' ? '<dt>Дальше</dt><dd>' + esc(d.next) + '</dd>' : '') +
      (d.nextReport ? '<dt>Следующий отчёт</dt><dd>' + esc(d.nextReport) + '</dd>' : '');
    const when = extras ? '<dl class="pw-details">' + extras + '</dl>' : '';
    const question =
      s.status === 'user'
        ? '<p class="pw-q">' +
          esc(d.next) +
          '</p><div class="pw-hint">' +
          ic('ask') +
          (state.pos === null ? 'Ответьте агенту в исходном чате' : 'Вопрос на момент этой записи') +
          '</div>'
        : '';
    return (
      '<section class="pw-live" aria-label="Текущий отчёт"><div class="pw-tinyhead">' +
      statusTag(s.status) +
      (!s.closed && d.attempt ? '<span class="pw-minor">Попытка ' + d.attempt + '</span>' : '') +
      stamp(s.closed ? s.recent : s.focus || s.recent) +
      '</div>' +
      '<p class="pw-report">' +
      esc(heroText(s)) +
      '</p>' +
      (s.closed
        ? '<div class="pw-when">История сохранена. Отправка отчётов выключена.</div>'
        : measure(d) +
          question +
          when +
          (s.requests.length > 1
            ? btn('next-question', ic('right') + 'Следующий вопрос', { class: 'pw-smallbtn' })
            : '')) +
      '</section>'
    );
  }
  function plan(s) {
    const entries = s.tasksInOrder
      .map((t) => {
        const r = s.tasks.get(t.id),
          d = r?.d || {},
          code = d.waitingFor === 'user' ? 'user' : d.status || 'none';
        const done = code === 'done',
          active = code === 'running',
          expanded = state.task === t.id;
        const [tag, symbol, tone] = statusMap[code];
        const icon =
          '<span aria-hidden="true" class="pw-stepic' +
          (done ? ' checked' : '') +
          '">' +
          ic(done ? 'done' : active ? 'ring' : symbol) +
          '</span>';
        const sub = !r ? 'Без отчёта' : done ? at(r) : tag;
        const caption =
          '<span class="pw-name">' +
          esc(t.title) +
          (t.extra ? ' <small class="pw-minor">Вне плана</small>' : '') +
          '</span><span class="pw-desc' +
          (!done && r ? ' active' : '') +
          '">' +
          esc(sub) +
          '</span>';
        const row = go('task', icon + caption + chev, t.id, {
          class: 'pw-taskrow',
          'aria-expanded': expanded,
          'aria-label': t.title + ' — ' + (r ? tag : 'без отчёта'),
        });
        let detail = '';
        if (expanded) {
          const deps = t.dependsOn
            ?.map((id) => s.tasksInOrder.find((v) => v.id === id)?.title || id)
            .join(', ');
          detail =
            '<div class="pw-text"><p>' +
            esc(d.summary || 'Агент пока не прислал статус этой задачи.') +
            '</p>' +
            (d.next ? '<p>' + esc(d.next) + '</p>' : '') +
            (deps ? '<p class="pw-minor">После этапа «' + esc(deps) + '»</p>' : '') +
            (r ? '<p class="pw-minor">' + esc(tag) + ' · ' + at(r, true) + '</p>' : '') +
            '</div>';
        }
        return '<div class="pw-task" style="--tone:var(--' + tone + ')">' + row + detail + '</div>';
      })
      .join('');
    let desc = '';
    if (s.plan) {
      const changes = s.plans.length > 1;
      desc =
        '<div class="pw-reason">' +
        btn('why', ic('ipc') + (changes ? 'Почему изменился план' : 'Пояснение к плану') + chev, {
          'aria-expanded': state.why,
        }) +
        (state.why
          ? '<p>' +
            esc(s.plan.d.reason) +
            '</p>' +
            (changes
              ? go('jump', ic('history') + 'Предыдущий план · ' + at(s.plans.at(-2)), s.plans.at(-2).i, {
                  class: 'pw-smallbtn',
                })
              : '')
          : '') +
        '</div>';
    }
    return '<div class="pw-list">' + entries + '</div>' + desc;
  }
  function architecture(s) {
    const index = state.arch < 0 ? s.maps.length - 1 : Math.min(state.arch, s.maps.length - 1);
    const rec = s.maps[index],
      d = rec.d;
    const arrow =
      '<svg class="pw-connector" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"><defs><marker id="pw-head" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="12" refX="6" refY="6" orient="auto"><path d="M1 1L6 6L1 11"/></marker></defs><line x1="1" y1="8" x2="95%" y2="8" marker-end="url(#pw-head)"/></svg>';
    const step = (p, dir, name) =>
      go('arch', ic(dir), p, { disabled: p < 0 || p >= s.maps.length ? '' : null, 'aria-label': name });
    const pager =
      s.maps.length > 1
        ? '<div class="pw-pager">' +
          step(index - 1, 'left', 'Предыдущая версия схемы') +
          '<span>Версия ' +
          (index + 1) +
          ' из ' +
          s.maps.length +
          '</span>' +
          step(index + 1, 'right', 'Следующая версия схемы') +
          '</div>'
        : '';
    let graph = '',
      card = '';
    if (d.nodes) {
      const nm = (id) => d.nodes.find((v) => v.id === id)?.label || id;
      const nodeIcon = (id) =>
        ({
          mcp: 'ipc',
          panel: 'chart',
          service: 'database',
          store: 'database',
          db: 'database',
          api: 'database',
          filter: 'filter',
          csv: 'doc',
        })[id] || 'box';
      const labels = d.nodes.map((v) =>
        go(
          'node',
          ic(nodeIcon(v.id)) +
            '<span>' +
            esc(v.label) +
            '</span>' +
            (v.stage === 'proposed' ? '<small>Предложен</small>' : ''),
          v.id,
          { class: 'pw-node ' + v.stage, 'aria-pressed': state.node === v.id },
        ),
      );
      const chain =
        d.nodes.length <= 4 &&
        d.edges.length === d.nodes.length - 1 &&
        d.nodes.slice(1).every((v, i) => d.edges.some((e) => e.from === d.nodes[i].id && e.to === v.id));
      const links = (edges) =>
        edges
          .map(
            (e) =>
              '<p>' +
              esc(nm(e.from)) +
              ' → ' +
              esc(nm(e.to)) +
              (e.label ? ' · ' + esc(e.label) : '') +
              '</p>',
          )
          .join('');
      graph =
        '<div class="pw-chart' +
        (chain ? '' : ' pw-wrapnodes') +
        '" aria-label="Связи компонентов">' +
        labels
          .map(
            (v, i) =>
              (chain && i
                ? i === 1
                  ? arrow
                  : arrow.slice(0, arrow.indexOf('<defs>')) + arrow.slice(arrow.indexOf('<line'))
                : '') + v,
          )
          .join('') +
        '</div>';
      if (!chain && !state.node && d.edges.length)
        card = '<div class="pw-nodeinfo"><strong>Связи</strong>' + links(d.edges) + '</div>';
      const node = d.nodes.find((v) => v.id === state.node);
      if (node) {
        const edges = links(d.edges.filter((e) => e.from === node.id || e.to === node.id));
        card =
          '<div class="pw-nodeinfo"><strong>' +
          esc(node.label) +
          ' · ' +
          (node.stage === 'proposed' ? 'Предложен' : 'Реализован') +
          '</strong>' +
          edges +
          '</div>';
      }
    }
    return (
      '<div class="pw-toolbar pw-flex"><span class="pw-minor">Отчёт агента · ' +
      at(rec) +
      '</span>' +
      pager +
      '</div>' +
      graph +
      card +
      '<p class="pw-archdesc">' +
      esc(d.description) +
      (d.reason ? ' ' + esc(d.reason) : '') +
      '</p>'
    );
  }
  function eventSummary(r) {
    const e = r.event,
      d = r.d;
    switch (e.type) {
      case 'session.opened':
        return ['Начало сессии', d.goal || d.title];
      case 'session.closed':
        return [
          'Сессия закрыта',
          d.reason === 'user_request' ? 'По просьбе пользователя' : 'Период работы завершён',
        ];
      case 'task.updated':
        return [
          statusMap[d.waitingFor === 'user' ? 'user' : d.status][0],
          d.summary + (d.waitingFor === 'user' ? ' ' + d.next : ''),
        ];
      case 'plan.revised':
        return ['План работы', d.reason];
      case 'note.added':
        return [{ decision: 'Решение', summary: 'Итог', update: 'Заметка' }[d.kind] || 'Заметка', d.text];
      case 'check.reported':
        return ['Проверка · ' + d.name, d.summary];
      case 'architecture.snapshot':
        return ['Архитектура', d.description];
      case 'media.stream':
        return ['Трансляция', d.streamId + ' · ' + (d.state === 'available' ? 'Доступна' : 'Завершена')];
      case 'artifact.shared':
        return ['Материал', d.name];
      default:
        return ['Сообщение агента', e.type];
    }
  }
  function history(s) {
    const only = state.only && s.unread > 0;
    const rows = s.rows
      .slice()
      .reverse()
      .filter((r) => !only || r.seq > (state.read[s.id] || 0));
    const header =
      '<div class="pw-flex pw-toolbar">' +
      (s.unread
        ? btn('only', 'Новые ' + count(s.unread, true), { class: 'pw-smallbtn', 'aria-pressed': only }) +
          btn('read', ic('double') + 'Отметить прочитанным', { class: 'pw-smallbtn' })
        : '<span class="pw-hint">' + ic('double') + 'Все сообщения просмотрены</span>') +
      '</div>';
    const entries = rows
      .slice(0, state.limit)
      .map((r) => {
        const [name, text] = eventSummary(r);
        return go(
          'jump',
          '<time datetime="' +
            r.receivedAt +
            '">' +
            at(r, true) +
            (date(r) !== date(s.recent) ? '<br>' + date(r) : '') +
            '</time><span><b>' +
            (r.seq > (state.read[s.id] || 0) ? '<i aria-label="Новое"></i>' : '') +
            esc(name) +
            '</b><span class="pw-eventtext">' +
            esc(text) +
            '</span></span>' +
            ic('history'),
          r.i,
          { class: 'pw-event', 'aria-label': 'Показать на ' + at(r, true) + ' · ' + name + ' · ' + text },
        );
      })
      .join('');
    return (
      header +
      entries +
      (rows.length > state.limit
        ? btn('more', 'Ещё ' + Math.min(5, rows.length - state.limit) + ic('down'), { class: 'pw-smallbtn' })
        : '')
    );
  }
  function files(s) {
    const list = s.artifacts
      .map((r) => {
        const on = state.file === r.d.artifactId;
        return (
          go(
            'file',
            ic('doc') +
              '<span class="pw-name">' +
              esc(r.d.name) +
              '</span><span class="pw-desc">' +
              at(r) +
              '</span>' +
              chev,
            r.d.artifactId,
            { 'aria-expanded': on, class: 'pw-taskrow' },
          ) +
          (on
            ? '<div class="pw-text"><p>Передан в ' +
              at(r, true) +
              ' · ' +
              esc(r.d.artifactId) +
              '</p><p>Агент передал сведения о материале. Сам файл остаётся в исходном чате или проекте.</p></div>'
            : '')
        );
      })
      .join('');
    return '<div class="pw-list">' + list + '</div>';
  }
  function checks(s) {
    const text = { passed: 'Успешно', failed: 'Ошибка', inconclusive: 'Нет однозначного результата' };
    const colors = { passed: 'accent', failed: 'danger', inconclusive: 'gold' };
    return s.checks
      .slice()
      .reverse()
      .map(
        (r) =>
          '<div class="pw-check"><div class="pw-tinyhead"><strong style="color:var(--' +
          colors[r.d.outcome] +
          ')">' +
          esc(text[r.d.outcome]) +
          '</strong>' +
          stamp(r) +
          '</div><strong>' +
          esc(r.d.name) +
          '</strong><p>' +
          esc(r.d.summary) +
          '</p><p class="pw-minor">По сообщению агента · ' +
          esc(s.titles.get(r.event.taskId) || r.event.taskId) +
          (r.d.attempt ? ' · Попытка ' + r.d.attempt : '') +
          '</p></div>',
      )
      .join('');
  }
  function streams(s) {
    return Array.from(s.streams.values())
      .map(
        (r) =>
          '<div class="pw-check"><strong>' +
          esc(r.d.streamId) +
          '</strong><p>' +
          (r.d.state === 'available' ? 'Источник доступен' : 'Трансляция завершена') +
          ' · ' +
          at(r, true) +
          '</p><p class="pw-minor">Только состояние потока. Плеер и запись не подключены.</p></div>',
      )
      .join('');
  }
  // Каждая вкладка определяет условие видимости и собственный способ отображения.
  const modules = (s) => [
    ...(s.tasksInOrder.length
      ? [['plan', s.plan ? 'План' : 'Задачи', 'list', s.tasksInOrder.length, plan]]
      : []),
    ...(s.maps.length ? [['map', 'Архитектура', 'chart', 0, architecture]] : []),
    ...(s.checks.length ? [['checks', 'Проверки', 'double', s.checks.length, checks]] : []),
    ...(s.artifacts.length ? [['files', 'Файлы', 'paperclip', s.artifacts.length, files]] : []),
    ...(s.streams.size ? [['streams', 'Трансляции', 'stream', s.streams.size, streams]] : []),
    ['log', 'История', 'history', s.unread, history],
  ];
  function detail(list, s) {
    const items = modules(s);
    const pane = items.find((a) => a[0] === state.pane)?.[0] || items[0][0];
    const tabs = items
      .map(([id, text, sym, n]) =>
        go('pane', ic(sym) + esc(text) + (n ? count(n, id === 'log') : ''), id, {
          'aria-pressed': pane === id,
        }),
      )
      .join('');
    const draw = items.find((a) => a[0] === pane)[4];
    return (
      '<div class="pw-split">' +
      sidebar(list, s) +
      '<section class="pw-main" style="' +
      colorStyle(s) +
      '" aria-label="' +
      esc(s.title) +
      '">' +
      heading(s) +
      '<p class="pw-subtitle">' +
      esc(s.goal) +
      '</p>' +
      current(s) +
      '<nav class="pw-tabs" aria-label="Разделы сессии">' +
      tabs +
      '</nav><div class="pw-module">' +
      draw(s) +
      '</div></section></div>'
    );
  }
  return { detail, grid, age };
}
export { btn, go, esc, plural, ic };
