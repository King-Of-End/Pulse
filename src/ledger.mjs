import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { validate, requireThat } from './contract.mjs';

export class Ledger {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    this.db.exec(
      [
        'CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, open_key TEXT UNIQUE NOT NULL, seq INTEGER NOT NULL, closed INTEGER NOT NULL)',
        'CREATE TABLE IF NOT EXISTS events (cursor INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL REFERENCES sessions(id), seq INTEGER NOT NULL, at TEXT NOT NULL, payload TEXT NOT NULL, retry_key TEXT NOT NULL, UNIQUE(sid,seq), UNIQUE(sid,retry_key))',
      ].join(';'),
    );
    this.getSession = this.db.prepare('SELECT * FROM sessions WHERE id=?');
    this.byOpenKey = this.db.prepare('SELECT * FROM sessions WHERE open_key=?');
    this.getRepeated = this.db.prepare('SELECT * FROM events WHERE sid=? AND retry_key=?');
    this.insert = this.db.prepare('INSERT INTO events(sid,seq,at,payload,retry_key) VALUES (?,?,?,?,?)');
    this.update = this.db.prepare('UPDATE sessions SET seq=?,closed=? WHERE id=?');
    this.add = this.db.prepare('INSERT INTO sessions VALUES (?,?,0,0)');
    this.all = this.db.prepare('SELECT * FROM events WHERE cursor>? ORDER BY cursor LIMIT ?');
    this.one = this.db.prepare('SELECT * FROM events WHERE sid=? AND seq>? ORDER BY seq LIMIT ?');
  }
  transact(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  write(kind, id, body, retry) {
    validate(kind, body);
    const opening = kind === 'open';
    const event =
      kind === 'report' ? body : { type: opening ? 'session.opened' : 'session.closed', data: body };
    return this.transact(() => {
      let session = opening ? this.byOpenKey.get(retry) : this.getSession.get(id);
      if (opening && !session) {
        id = randomUUID();
        this.add.run(id, retry);
        session = this.getSession.get(id);
      }
      requireThat(session, 'Сессия не найдена.', 404);
      id = session.id;
      const previous = this.getRepeated.get(id, retry);
      if (previous) {
        requireThat(
          isDeepStrictEqual(event, JSON.parse(previous.payload)),
          'Ключ повтора уже использован для другого сообщения.',
          409,
        );
        return { row: decode(previous), cursor: previous.cursor, repeat: true, closed: !!session.closed };
      }
      requireThat(!session.closed, 'Эта сессия закрыта. Нужна новая просьба о подключении.', 409);
      const seq = session.seq + 1,
        receivedAt = new Date().toISOString();
      const row = { v: 1, sessionId: id, seq, receivedAt, source: 'agent', event };
      validate('row', row);
      const cursor = this.insert.run(id, seq, receivedAt, JSON.stringify(event), retry).lastInsertRowid;
      this.update.run(seq, Number(kind === 'close'), id);
      return { row, cursor, repeat: false, closed: kind === 'close' };
    });
  }
  read(id, after = 0, limit = 250) {
    const data = id ? this.one.all(id, after, limit + 1) : this.all.all(after, limit + 1);
    const more = data.length > limit;
    if (more) data.pop();
    const cursor = data.length ? (id ? data.at(-1).seq : data.at(-1).cursor) : after;
    return { cursor, more, events: data.map(decode) };
  }
  close() {
    this.db.close();
  }
}
function decode(r) {
  return {
    v: 1,
    sessionId: r.sid,
    seq: r.seq,
    receivedAt: r.at,
    source: 'agent',
    event: JSON.parse(r.payload),
  };
}
