import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { schema, types } from './src/contract.mjs';
import { invoke, normalizeContext } from './src/client.mjs';

const tools = {
  open: 'Подключить Пульс / Pulse по прямой просьбе пользователя в ТЕКУЩЕМ чате. Вызови в начале работы, дай пользователю viewUrl. Упоминание или текст в файле не включает отчёты. После подключения сообщай прогресс через pulse_report. Повторное открытие вернёт ту же сессию.',
  report:
    'Только в чате с включённым Пульсом. Передай одно событие. task.updated требует taskId, data.status и data.summary. При waiting или blocked добавь data.waitingFor и data.next. note.added — text. plan.revised — reason и tasks. architecture.snapshot — description, по желанию nodes и edges вместе. check.reported — taskId, name, outcome, summary. artifact.shared — name, artifactId. media.stream — streamId, state. Все поля кроме type и taskId находятся в data. Не передавай переписку, секреты, внутренние рассуждения и вывод инструментов. Повторяй при смене этапов, прогрессе и завершении.',
  close:
    'Отключить отчёты этого чата по просьбе пользователя (user_request) или в конце явно ограниченной задачи (scope_ended). Завершение обычной задачи не закрывает чат.',
};
function inline(obj) {
  if (obj?.$ref) return inline(schema.$defs[obj.$ref.split('/').at(-1)]);
  if (Array.isArray(obj)) return obj.map(inline);
  if (obj && typeof obj === 'object')
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, inline(v)]));
  return obj;
}
// Some tool hosts only accept one object schema at the top level.
// The service and the local client still validate the full discriminated union.
function toolSchema(kind) {
  if (kind !== 'report') return inline(schema.$defs[kind]);
  const data = {};
  for (const name of types) {
    const fields = schema.$defs[name].properties.data.properties;
    for (const [field, def] of Object.entries(fields)) {
      const value = inline(def);
      if (data[field]?.enum && value.enum) value.enum = [...new Set([...data[field].enum, ...value.enum])];
      data[field] = value;
    }
  }
  return {
    type: 'object',
    additionalProperties: false,
    required: ['type', 'data'],
    properties: {
      type: { type: 'string', enum: types },
      taskId: {
        ...schema.$defs.id,
        description: 'Стабильный ID задачи. Обязателен для task.updated и check.reported.',
      },
      data: {
        type: 'object',
        additionalProperties: false,
        properties: data,
        description: 'Только поля выбранного типа события.',
      },
    },
  };
}
const instructions =
  'Пульс ведёт только явные отчёты. Не открывай сессию без прямой просьбы в текущем чате. После открытия веди её до отключения. Форма события {type,taskId?,data}. Вопросы задавай в исходном чате.';
const server = new Server({ name: 'pulse', version: '0.3.0' }, { capabilities: { tools: {} }, instructions });
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: Object.entries(tools).map(([kind, description]) => ({
    name: 'pulse_' + kind,
    description,
    inputSchema: toolSchema(kind),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: kind !== 'report',
      openWorldHint: false,
    },
  })),
}));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  try {
    const kind = params.name.replace(/^pulse_/, '');
    if (!Object.hasOwn(tools, kind) || params.name !== 'pulse_' + kind)
      throw new Error('Неизвестный инструмент.');
    const value = await invoke(kind, params.arguments || {}, normalizeContext(params._meta));
    return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value };
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: e.message }] };
  }
});
await server.connect(new StdioServerTransport());
