// Writes what options the rules of `runes lint` take, from their schemas. `npm ci --prefix tests/lint --ignore-scripts` first.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..');
const require = createRequire(join(root, 'tests/lint/x.js'));
const svelte = (await import(pathToFileURL(require.resolve('eslint-plugin-svelte')))).default;
const typed = require('typescript-eslint').plugin;
const { builtinRules } = require('eslint/use-at-your-own-risk');
const table = readFileSync(join(root, 'pkg/lint/src/rules.blood'), 'utf8');
const names = [...table.matchAll(/^ {4}\.\w+ => "((?:svelte\/|@typescript-eslint\/)?(?:@typescript-eslint\/)?[a-z-]+)"$/gm)].map(([, name]) => name);
const rule = (name) => (name.startsWith('svelte/') ? svelte.rules[name.slice(7)] : name.startsWith('@') ? typed.rules[name.split('/')[1]] : builtinRules.get(name));

const KNOWN = ['type', 'enum', 'properties', 'additionalProperties', 'required', 'items', 'additionalItems', 'minItems', 'maxItems', 'uniqueItems', 'minimum', 'minLength', 'minProperties', 'oneOf', 'anyOf'];
function plain(schema, whole) {
	if (Array.isArray(schema)) return schema.map((one) => plain(one, whole));
	if (typeof schema !== 'object') return schema;
	if (schema.$ref) return plain(schema.$ref.split('/').slice(1).reduce((at, key) => at[key], whole), whole);
	const entries = Object.entries(schema).filter(([key]) => !['description', 'default', '$defs', 'definitions'].includes(key));
	for (const [key] of entries) if (!KNOWN.includes(key)) throw new Error(`the validator doesn't know ${key}`);
	return Object.fromEntries(entries.map(([key, value]) => [key, key === 'properties' ? Object.fromEntries(Object.entries(value).map(([name, one]) => [name, plain(one, whole)])) : ['items', 'additionalItems', 'additionalProperties', 'oneOf', 'anyOf'].includes(key) ? plain(value, whole) : value]));
}
const lines = names.map((name) => {
	const { schema = [] } = rule(name)?.meta ?? {};
	const whole = Array.isArray(schema) ? { type: 'array', items: plain(schema, schema.length ? { items: schema, ...schema[0] } : {}), additionalItems: false } : plain(schema, schema);
	return `  (${JSON.stringify(name)}, r#"${JSON.stringify(whole)}"#),`;
});
writeFileSync(
	join(root, 'pkg/lint/src/schemas.blood'),
	`namespace runes.lint

// Made by \`tools/lint-options.mjs\`: what options each rule takes, as a schema for JSON.
priv const SCHEMAS: [(str, str); ${lines.length}] = [
${lines.join('\n')}
]
`
);
