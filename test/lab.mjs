import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { keys, root } from '../src/local.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import assert from 'node:assert/strict';

export async function lab(options = {}) {
  const parent = resolve(process.env.PULSE_TEST_DIR || tmpdir());
  mkdirSync(parent, { recursive: true });
  const home = mkdtempSync(join(parent, 'pulse-check-'));
  const serverKey = keys(home);
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  const origin = 'http://127.0.0.1:' + port;
  await new Promise((resolve) => probe.close(resolve));
  const env = {
    PULSE_PORT: String(port),
    PULSE_HOME: home,
    PULSE_CONTEXT: '',
    PULSE_DISABLED_TYPES: options.disabled || '',
  };
  let child;
  async function start() {
    child = spawn(process.execPath, [join(root, 'server.mjs')], {
      cwd: root,
      env: { ...process.env, ...env },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw new Error('Временный сервер остановился');
      }),
    ]);
    const response = await fetch(origin + '/health');
    assert.equal((await response.json()).instance, serverKey.identity);
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode) return;
    const exited = once(child, 'exit');
    try {
      await fetch(origin + '/v1/stop', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + serverKey.stop },
        signal: AbortSignal.timeout(2000),
      });
    } catch {
      child.kill();
    }
    const timer = setTimeout(() => child.kill(), 3000);
    await exited;
    clearTimeout(timer);
  }
  async function dispose() {
    await stop();
    if (dirname(home) === parent && basename(home).startsWith('pulse-check-'))
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
  }
  async function request(path, token, body, idem = randomUUID(), extra = {}) {
    const headers = {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'Idempotency-Key': idem,
      ...extra,
    };
    const res = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(6000),
    });
    return { ...(await res.json()), code: res.status };
  }
  async function open(title = 'Пример', key = randomUUID()) {
    const res = await request('/v1/sessions', serverKey.create, { title }, key);
    assert([200, 201].includes(res.code), res.error);
    return { ...res, viewToken: new URL(res.viewUrl).hash.slice(1), path: '/v1/sessions/' + res.sessionId };
  }
  const push = (s, report, id) => request(s.path + '/events', s.writeToken, report, id);
  const get = (s, after = 0) => request(s.path + '/events?after=' + after, s.viewToken);
  async function mcp() {
    const client = new Client({ name: 'pulse-test', version: '0.3.0' }, { capabilities: {} });
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [join(root, 'mcp.mjs')], cwd: root, env }),
    );
    const call = (threadId, op, data) =>
      client.callTool({ name: 'pulse_' + op, arguments: data, _meta: threadId ? { threadId } : {} });
    return { client, call };
  }
  await start();
  return { start, stop, dispose, request, open, push, get, mcp, key: serverKey, origin, env, home };
}
export const note = (text) => ({ type: 'note.added', data: { text } });
export const task = (summary, status = 'running', data = {}) => ({
  type: 'task.updated',
  taskId: 'same',
  data: { summary, status, ...data },
});
export const pause = sleep;
