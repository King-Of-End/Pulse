import { readFileSync } from 'node:fs';
import Ajv from 'ajv/dist/2020.js';
import formats from 'ajv-formats';

export const schema = JSON.parse(readFileSync(new URL('../event.schema.json', import.meta.url), 'utf8'));
export const types = schema.$defs.report.oneOf.map((x) => x.$ref.split('/').at(-1));

export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireThat(ok, message, status = 400) {
  if (!ok) throw new Problem(status, message);
}

let validators;
function compile() {
  const ajv = new Ajv({ strict: true, allErrors: true, ownProperties: true, verbose: false });
  formats(ajv);
  ajv.addSchema(schema, 'pulse');
  return Object.fromEntries(
    ['open', 'report', 'close', 'row'].map((t) => [
      t,
      ajv.getSchema(t === 'row' ? 'pulse' : 'pulse#/$defs/' + t),
    ]),
  );
}
export function validate(kind, input) {
  validators ??= compile();
  const test = validators[kind];
  if (!test(input)) {
    const errors = test.errors;
    const prefix = types.includes(input?.type) ? input.type : null;
    const issue =
      errors.find((e) => prefix && e.schemaPath.includes(prefix + '/')) ||
      errors.find((e) => !['oneOf', 'const', 'if'].includes(e.keyword)) ||
      errors[0];
    const reason = issue.params.additionalProperty || issue.params.missingProperty || '';
    throw new Problem(
      422,
      'Неверный формат ' +
        kind +
        ' ' +
        (issue.instancePath || '/') +
        ' — ' +
        issue.message +
        ' ' +
        String(reason).slice(0, 100),
    );
  }
  if (kind !== 'report') return;
  const d = input.data;
  if (d.progress?.total !== undefined)
    requireThat(d.progress.completed <= d.progress.total, 'Выполненный объём больше общего.', 422);
  if (input.type === 'plan.revised') {
    const tasks = new Map(d.tasks.map((t) => [t.id, t.dependsOn || []]));
    requireThat(tasks.size === d.tasks.length, 'Идентификаторы задач повторяются.', 422);
    const visited = new Set(),
      active = new Set();
    function visit(id) {
      requireThat(tasks.has(id), 'Неизвестная зависимость в плане.', 422);
      requireThat(!active.has(id), 'В плане есть цикл зависимостей.', 422);
      if (visited.has(id)) return;
      active.add(id);
      tasks.get(id).forEach(visit);
      active.delete(id);
      visited.add(id);
    }
    for (const id of tasks.keys()) visit(id);
  }
  if (input.type === 'architecture.snapshot' && d.nodes) {
    const ids = new Set(d.nodes.map((n) => n.id));
    requireThat(ids.size === d.nodes.length, 'Идентификаторы компонентов повторяются.', 422);
    requireThat(
      d.edges.every((e) => ids.has(e.from) && ids.has(e.to)),
      'Связь указывает на неизвестный компонент.',
      422,
    );
  }
}
