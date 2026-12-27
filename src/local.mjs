import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const dir = resolve(process.env.PULSE_HOME || join(root, 'var'));
export const port = Number(process.env.PULSE_PORT || 4318);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Проверьте PULSE_PORT.');
export const base = 'http://127.0.0.1:' + port;
export const random = () => randomBytes(32).toString('base64url');
export const derive = (secret, purpose) => createHmac('sha256', secret).update(purpose).digest('base64url');
export function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function keys(home = dir) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const path = join(home, 'local.key');
  if (!existsSync(path)) {
    try {
      writeFileSync(path, random(), { flag: 'wx', mode: 0o600 });
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
  const master = readFileSync(path, 'utf8').trim();
  if (!/^[a-zA-Z0-9_-]{43}$/.test(master)) throw new Error('Неверный ключ локального хранилища.');
  return {
    create: derive(master, 'create'),
    owner: derive(master, 'viewer'),
    stop: derive(master, 'stop'),
    identity: derive(master, 'instance').slice(0, 20),
    view: (id) => derive(master, 'read:' + id),
    write: (id) => derive(master, 'write:' + id),
    scope: (ctx) => derive(master, 'chat:' + ctx),
  };
}
