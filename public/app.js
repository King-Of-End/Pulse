import { collect, pick, questionList } from './model.js';
import { components, btn, ic, plural, at } from './modules.js';

const root = document.getElementById('pulse-workspace');
const find = (q) => root.querySelector(q);
const body = find('.pw-body'),
  rail = find('.pw-rail input');
const navGrid = find('[data-to="grid"]'),
  navDetail = find('[data-to="detail"]');
const toolbar = find('.pw-timebar'),
  access = find('.pw-access'),
  connection = find('.pw-connection');
navGrid.innerHTML = ic('grid') + 'Обзор';
navDetail.innerHTML = ic('columns') + 'Сессия';
find('[data-do="prev"]').innerHTML = ic('prev');
find('[data-do="next"]').innerHTML = ic('next');
const scope = location.pathname.split('/')[2] || '';
const key = 'pulse.view.' + (scope || 'home');
const storage = {
  read: (area, k) => {
    try {
      return JSON.parse(window[area].getItem(k));
    } catch {
      return null;
    }
  },
  save: (area, k, v) => {
    try {
      window[area].setItem(k, JSON.stringify(v));
    } catch {}
  },
};
const token = location.hash.slice(1) || storage.read('sessionStorage', key);
if (location.hash) {
  history.replaceState(null, '', location.pathname);
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) storage.save('sessionStorage', key, token);
}
window.addEventListener('hashchange', () => {
  if (location.hash) location.reload();
});
const single = scope ? '/v1/sessions/' + encodeURIComponent(scope) : '';
const snapshot = single ? single + '/events' : '/v1/snapshot';
const stream = single ? single + '/stream' : '/v1/live';
const feed = [],
  latest = new Map();
let cursor = 0;
const state = {
  mode: scope || find('.pw-window').clientWidth > 670 ? 'detail' : 'grid',
  sid: scope,
  pos: null,
  read: Object.create(null),
  back: null,
  question: '',
};
function reset(pane = 'plan') {
  Object.assign(state, { pane, task: '', node: '', arch: -1, file: '', why: false, limit: 10, only: false });
}
reset();
const ui = components(feed, state);
let current = [],
  chosen = null;
function announce(text) {
  find('.pw-say').textContent = text;
}
function service(text, ok) {
  connection.textContent = text;
  connection.dataset.ok = ok === true ? 'yes' : ok === false ? 'no' : '';
}
function empty(head, message) {
  navGrid.disabled = navDetail.disabled = true;
  body.innerHTML = '<section class="pw-empty"><h2>' + head + '</h2><p>' + message + '</p></section>';
}
function render() {
  if (!feed.length) {
    empty(
      'Сессий пока нет',
      'Напишите агенту <strong>«Подключи Пульс в этом чате»</strong>. Первый отчёт появится здесь автоматически.',
    );
    return;
  }
  navGrid.disabled = navDetail.disabled = false;
  const active = document.activeElement,
    focus = active?.dataset.do,
    focusTo = active?.dataset.to;
  current = collect(feed, state);
  chosen = pick(current, state);
  if (!state.sid) state.sid = chosen.id;
  const past = state.pos !== null,
    pos = state.pos ?? feed.length - 1;
  const qs = questionList(current);
  const showBar = past || (state.mode === 'detail' && state.pane === 'log');
  toolbar.hidden = !showBar;
  access.hidden = showBar;
  access.innerHTML = scope
    ? btn('copy', ic('link') + '<span>Ссылка на сессию</span>', {
        'aria-label': 'Скопировать ссылку на эту сессию',
      })
    : '<span class="pw-lbl">Личная панель · только просмотр</span>';
  rail.max = String(feed.length - 1);
  rail.value = String(pos);
  rail.disabled = feed.length === 1;
  rail.style.setProperty('--at', (feed.length === 1 ? 100 : (100 * pos) / (feed.length - 1)) + '%');
  rail.setAttribute('aria-valuetext', at(feed[pos], true) + ' · запись ' + (pos + 1) + ' из ' + feed.length);
  const time = find('.pw-clock');
  time.textContent = at(feed[pos], true);
  time.dateTime = feed[pos].receivedAt;
  find('[data-do="prev"]').disabled = pos === 0;
  find('[data-do="next"]').disabled = pos === feed.length - 1;
  find('[data-do="end"]').disabled = !past;
  const back = find('.pw-return');
  back.hidden = !past;
  const delta = feed.length - 1 - pos;
  back.innerHTML = past
    ? '<span>История · ' +
      new Date(feed[pos].receivedAt).toLocaleString('ru-RU') +
      (delta ? ' · ещё ' + delta + ' ' + plural(delta, 'запись', 'записи', 'записей') : '') +
      '</span>' +
      btn('back', ic('history') + 'Вернуться к просмотру', { class: 'pw-smallbtn' })
    : '';
  navGrid.setAttribute('aria-pressed', String(state.mode === 'grid'));
  navDetail.setAttribute('aria-pressed', String(state.mode === 'detail'));
  const label = qs.length + ' ' + plural(qs.length, 'вопрос к вам', 'вопроса к вам', 'вопросов к вам');
  find('.pw-inbox').innerHTML =
    qs.length && !past
      ? btn(
          'question',
          ic('ask') +
            '<b>' +
            qs.length +
            '</b><span class="pw-qlabel">' +
            label.slice(String(qs.length).length + 1) +
            '</span>',
          { 'aria-label': label },
        )
      : '';
  document.title =
    (qs.length && !past ? '(' + qs.length + ') ' : '') +
    (state.mode === 'grid' ? 'Обзор' : chosen.title) +
    ' · Пульс';
  body.innerHTML = state.mode === 'grid' ? ui.grid(current) : ui.detail(current, chosen);
  if (focus && !active.isConnected) {
    const target = [...root.querySelectorAll('button')].find(
      (x) => x.dataset.do === focus && x.dataset.to === focusTo && !x.disabled && x.getClientRects().length,
    );
    (target || navDetail).focus({ preventScroll: true });
  }
}
function select(sid, question = '') {
  state.sid = sid;
  state.mode = 'detail';
  state.question = question;
  reset();
}
function seek(pos) {
  if (!state.back) {
    const { read, back, ...view } = state;
    state.back = view;
  }
  state.pos = Math.max(0, Math.min(feed.length - 1, pos));
  state.question = '';
  reset(state.pane);
}
function resume(back) {
  if (back && state.back) Object.assign(state, state.back);
  state.pos = state.back = null;
}
root.addEventListener('click', async (ev) => {
  const button = ev.target.closest('button[data-do]');
  if (!button || button.disabled || !chosen) return;
  const { do: action, to } = button.dataset,
    s = chosen;
  switch (action) {
    case 'view':
      state.mode = to;
      break;
    case 'session':
      select(to);
      break;
    case 'question':
    case 'next-question': {
      const qs = questionList(action === 'question' ? current : [s]);
      const index = qs.findIndex(
        (q) => state.mode === 'detail' && q.sid === s.id && q.task === s.focus?.event.taskId,
      );
      const q = qs[(index + 1) % qs.length];
      if (q) select(q.sid, q.task);
      break;
    }
    case 'copy': {
      const link = location.origin + location.pathname + '#' + token;
      try {
        await navigator.clipboard.writeText(link);
        button.textContent = 'Ссылка скопирована';
        setTimeout(() => {
          if (button.isConnected) button.innerHTML = ic('link') + '<span>Ссылка на сессию</span>';
        }, 2000);
      } catch {
        window.prompt('Ссылка только на просмотр этой сессии', link);
      }
      return;
    }
    case 'pane':
      reset(to);
      break;
    case 'task':
      state.task = state.task === to ? '' : to;
      break;
    case 'why':
      state.why = !state.why;
      break;
    case 'arch':
      state.arch = Number(to);
      state.node = '';
      break;
    case 'node':
      state.node = state.node === to ? '' : to;
      break;
    case 'file':
      state.file = state.file === to ? '' : to;
      break;
    case 'only':
      state.only = !state.only;
      state.limit = 10;
      break;
    case 'read': {
      const k = 'pulse.read.' + s.id;
      state.read[s.id] = Math.max(
        s.recent.seq,
        state.read[s.id] || 0,
        Number(storage.read('localStorage', k)) || 0,
      );
      storage.save('localStorage', k, state.read[s.id]);
      state.only = false;
      break;
    }
    case 'more':
      state.limit += 10;
      break;
    case 'jump': {
      seek(Number(to));
      state.sid = s.id;
      state.pane = 'plan';
      if (feed[state.pos].event.type === 'architecture.snapshot') state.pane = 'map';
      break;
    }
    case 'prev':
      seek((state.pos ?? feed.length - 1) - 1);
      break;
    case 'next':
      seek((state.pos ?? feed.length - 1) + 1);
      break;
    case 'end':
      resume(false);
      break;
    case 'back':
      resume(true);
      break;
    default:
      return;
  }
  render();
});
rail.addEventListener('input', () => {
  seek(rail.valueAsNumber);
  render();
});
window.addEventListener('storage', (ev) => {
  if (!ev.key?.startsWith('pulse.read.')) return;
  const sid = ev.key.slice('pulse.read.'.length);
  if (latest.has(sid)) {
    state.read[sid] = Number(ev.newValue) || 0;
    render();
  }
});
setInterval(() => {
  if (state.pos !== null || document.hidden) return;
  for (const time of root.querySelectorAll('.pw-caption time'))
    time.textContent = ui.age({ receivedAt: time.dateTime });
}, 15000);

function accept(page) {
  for (const event of page.events) {
    const { sessionId: id, seq } = event;
    const prev = latest.get(id) || 0;
    if (prev >= seq) continue;
    if (seq !== prev + 1 || (scope && id !== scope)) throw new Error('Проверьте порядок событий.');
    if (!prev) state.read[id] = Number(storage.read('localStorage', 'pulse.read.' + id)) || 0;
    feed.push(event);
    latest.set(id, seq);
  }
  cursor = page.cursor;
}
async function request(path, signal) {
  const res = await fetch(path + '?after=' + cursor, {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
  if (!res.ok) {
    if (res.status === 403 || res.status === 404) throw new Error('access');
    throw new Error('Сервис пока недоступен.');
  }
  return res;
}
async function subscribe(signal) {
  const res = await request(stream, signal);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  service('Сервер доступен', true);
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
      let end;
      while ((end = text.indexOf('\n\n')) >= 0) {
        const block = text.slice(0, end);
        text = text.slice(end + 2);
        const line = block.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        accept(JSON.parse(line.slice(5)));
        render();
        announce('Получены отчёты · ' + at(feed.at(-1), true));
      }
    }
  } finally {
    reader.releaseLock();
  }
}
async function listen() {
  if (!token) {
    service('Требуется ссылка');
    return empty(
      'Откройте ссылку из чата',
      'Для доступа ко всем своим сессиям запустите <code>node pulse.mjs view</code> в папке «Пульса».',
    );
  }
  let wait = 900;
  while (true) {
    const controller = new AbortController();
    try {
      let page;
      do {
        page = await (await request(snapshot, AbortSignal.timeout(10000))).json();
        accept(page);
      } while (page.more);
      render();
      wait = 900;
      await subscribe(controller.signal);
    } catch (error) {
      if (error.message === 'access') {
        service('Нет доступа', false);
        empty('Ссылка недоступна', 'Проверьте ссылку на сессию у агента.');
        toolbar.hidden = access.hidden = true;
        find('.pw-inbox').replaceChildren();
        find('.pw-return').hidden = true;
        return;
      }
    } finally {
      controller.abort();
    }
    service('Связь прервана · переподключение', false);
    if (!feed.length)
      empty(
        'Нет связи с Пульсом',
        'Проверьте, запущен ли локальный сервер. Страница подключится автоматически.',
      );
    await new Promise((resolve) => setTimeout(resolve, wait));
    wait = Math.min(10000, wait * 1.7);
  }
}
listen();
