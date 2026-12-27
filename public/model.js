// Представление строится исключительно по сообщениям, отправленным агентом.
export const statusMap = {
  queued: ['В очереди', 'thin', 'muted'],
  running: ['В работе', 'pulse', 'accent'],
  waiting: ['Ожидание', 'clock', 'blue'],
  user: ['Нужен ответ', 'ask', 'gold'],
  blocked: ['Есть препятствие', 'failure', 'danger'],
  failed: ['Ошибка', 'failure', 'danger'],
  cancelled: ['Отменена', 'failure', 'muted'],
  done: ['Задача выполнена', 'success', 'accent'],
  closed: ['Сессия закрыта', 'archive', 'muted'],
  none: ['Нет статуса', 'thin', 'muted'],
};
export function collect(feed, state) {
  const data = new Map();
  for (let i = 0; i < feed.length && i <= (state.pos ?? Infinity); i++) {
    const rec = feed[i],
      id = rec.sessionId,
      e = rec.event,
      d = e.data;
    if (e.type === 'session.opened') {
      const tone = ['accent', 'blue', 'violet', 'gold'][data.size % 4];
      data.set(id, {
        ...d,
        id,
        agentLabel: d.agentLabel || 'Агент',
        subject: tone,
        rows: [],
        tasks: new Map(),
        plans: [],
        maps: [],
        artifacts: [],
        checks: [],
        streams: new Map(),
        titles: new Map(),
        closed: false,
      });
    }
    const s = data.get(id);
    if (!s || rec.seq !== s.rows.length + 1) throw new Error('В журнале пропущена запись');
    const row = { ...rec, i, d };
    s.rows.push(row);
    switch (e.type) {
      case 'plan.revised':
        s.plans.push(row);
        for (const t of d.tasks) s.titles.set(t.id, t.title);
        break;
      case 'architecture.snapshot':
        s.maps.push(row);
        break;
      case 'task.updated':
        s.tasks.set(e.taskId, row);
        if (d.title) s.titles.set(e.taskId, d.title);
        break;
      case 'artifact.shared':
        s.artifacts.push(row);
        break;
      case 'check.reported':
        s.checks.push(row);
        break;
      case 'media.stream':
        s.streams.set(d.streamId, row);
        break;
      case 'session.closed':
        s.closed = true;
        break;
    }
  }
  return [...data.values()].reverse().map((s) => {
    s.recent = s.rows.at(-1);
    s.plan = s.plans.at(-1);
    s.tasksInOrder = (s.plan?.d.tasks || []).map((t) => ({ ...t }));
    for (const [k] of s.tasks)
      if (!s.tasksInOrder.some((t) => t.id === k))
        s.tasksInOrder.push({ id: k, title: s.titles.get(k) || k, extra: !!s.plan });
    s.unread = Math.max(0, s.recent.seq - (state.read[s.id] || 0));
    const ordered = Array.from(s.tasks.values()).sort((x, y) => y.seq - x.seq);
    s.requests = s.closed ? [] : ordered.filter((r) => r.d.waitingFor === 'user');
    const q = s.requests.find((r) => r.event.taskId === state.question) || s.requests[0];
    s.focus = q || ordered.find((r) => ['running', 'waiting', 'blocked'].includes(r.d.status)) || ordered[0];
    s.status = s.closed ? 'closed' : q ? 'user' : s.focus?.d.status || 'none';
    s.tone = statusMap[s.status][2];
    s.latestNote = s.rows.findLast((r) => r.event.type === 'note.added');
    return s;
  });
}
export function questionList(list) {
  return list.flatMap((s) => s.requests.map((r) => ({ sid: s.id, task: r.event.taskId, title: s.title })));
}
export const pick = (list, state) => list.find((s) => s.id === state.sid) || list[0];
