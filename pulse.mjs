import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { root, keys, base } from './src/local.mjs';
import { invoke, ensureService, stopService, health, normalizeContext } from './src/client.mjs';

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'view' || cmd === 'start' || cmd === 'launch') {
    await ensureService();
    const url = base + '/#' + keys().owner;
    if (cmd !== 'launch') return console.log(url);
    const [program, args] =
      process.platform === 'win32'
        ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
        : process.platform === 'darwin'
          ? ['open', [url]]
          : ['xdg-open', [url]];
    const opener = spawn(program, args, { windowsHide: true, stdio: 'ignore', detached: true });
    opener.on('error', () => console.error('Откройте личную панель командой node pulse.mjs view'));
    opener.unref();
    return;
  }
  if (cmd === 'stop') {
    await stopService();
    return console.log('Сервер остановлен. Журнал сохранён.');
  }
  if (cmd === 'status')
    return console.log((await health()) ? 'Пульс работает · ' + base : 'Пульс остановлен.');
  if (!['open', 'report', 'close', 'tools', 'batch'].includes(cmd))
    throw new Error(
      'node pulse.mjs start | status | launch | view | open | report | batch | close | tools | stop',
    );
  const raw =
    cmd === 'tools'
      ? null
      : arg?.startsWith('@')
        ? readFileSync(arg.slice(1), 'utf8')
        : arg || readFileSync(0, 'utf8');
  const body = raw === null ? null : JSON.parse(raw.replace(/^\uFEFF/, ''));
  const meta = process.env.PULSE_CONTEXT ? {} : { threadId: process.env.CODEX_THREAD_ID };
  const calls = cmd === 'batch' ? body : [{ op: cmd, data: body }];
  if (process.env.PULSE_TRANSPORT === 'http' && cmd !== 'tools') {
    for (const c of calls) console.log(JSON.stringify(await invoke(c.op, c.data, normalizeContext(meta))));
    return;
  }
  const client = new Client({ name: 'pulse-local-client', version: '0.3.0' }, { capabilities: {} });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('PULSE_')));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(root, 'mcp.mjs')],
    cwd: root,
    env,
  });
  try {
    await client.connect(transport);
    if (cmd === 'tools')
      return console.log(JSON.stringify((await client.listTools()).tools.map((t) => t.name)));
    for (const call of calls) {
      const res = await client.callTool({ name: 'pulse_' + call.op, arguments: call.data, _meta: meta });
      if (res.isError) throw new Error(res.content[0].text);
      console.log(res.content[0].text);
    }
  } finally {
    await client.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
