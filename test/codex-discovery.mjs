import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import assert from 'node:assert/strict';

// Only ask for this named MCP server. Do not start a thread or make model calls.
const server = spawn(process.argv[2] || 'codex', ['app-server', '--stdio'], {
  windowsHide: true,
  stdio: ['pipe', 'pipe', 'ignore'],
});
const lines = createInterface({ input: server.stdout });
const send = (p) => server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...p }) + '\n');
const timeout = setTimeout(() => {
  server.kill();
  console.error('Codex не ответил за 25 секунд.');
  process.exitCode = 1;
}, 25000);
let done = false;
try {
  send({
    id: 1,
    method: 'initialize',
    params: {
      clientInfo: { name: 'pulse_verification', title: 'Проверка Пульса', version: '0.3.0' },
      capabilities: { experimentalApi: true },
    },
  });
  for await (const line of lines) {
    const packet = JSON.parse(line);
    if (packet.error) throw new Error(packet.error.message);
    if (packet.id === 1) {
      send({ method: 'initialized', params: {} });
      send({
        id: 2,
        method: 'mcpServerStatus/list',
        params: { serverName: 'pulse', detail: 'toolsAndAuthOnly' },
      });
    }
    if (packet.id === 2) {
      const info = packet.result.data.find((s) => s.name === 'pulse');
      assert(info, 'Codex не видит сервер pulse.');
      const tools = Object.keys(info.tools).sort();
      assert.deepEqual(tools, ['pulse_close', 'pulse_open', 'pulse_report']);
      console.log('Codex подтвердил инструменты:', tools.join(', '));
      done = true;
      break;
    }
  }
  assert(done, 'Проверка MCP не завершена.');
} finally {
  clearTimeout(timeout);
  lines.close();
  server.stdin.end();
  const timer = setTimeout(() => server.kill(), 2500);
  timer.unref();
}
