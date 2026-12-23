// Compares what we and Svelte know about the values of random expressions.
// usage: node tests/values.mjs SVELTE_PACKAGE [--count N] [--seed N] [--show N]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runPhase } from './phase.mjs';

const args = process.argv.slice(2);
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : Number(args.splice(at, 2)[1]);
};
const count = option('--count', 20000);
const show = option('--show', 10);
let state = option('--seed', 1);
const load = (file) => import(pathToFileURL(path.join(path.resolve(args[0]), 'src/compiler', file)));
const { parse } = await load('phases/1-parse/index.js');
const { create_scopes, ScopeRoot } = await load('phases/scope.js');
const compiler = await load('state.js');

const random = (n) => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0), (state >>> 8) % n);
const pick = (list) => list[random(list.length)];
const literals = ['0', '1', '2', '3', '7', '10', '31', '32', '33', '100', '255', '0.1', '0.5', '1.5', '2.5', '1e21', '1e-7', '123456789012345680000', '1.7976931348623157e308', '5e-324', '4294967296', '2147483648', '0x1f', '9007199254740993',
	"''", "'a'", "'b'", "'10'", "' 12 '", "'0x1F'", "'0b101'", "'1e3'", "'-5.5e1'", "'.5'", "'5.'", "'Infinity'", "'-Infinity'", "'1_000'", "'1n'", "'é'", "'😀'", "'\\ud83d'", "'\\ude00'", "'\\uffff'", "'12px'", "'null'", "'source'", "'\\n7\\t'", "'\\u00a08'",
	'true', 'false', 'null', 'undefined', '0n', '1n', '5n', '64n', '123456789012345678901234567890n', '/a/g', '/b/yi', 'NaN', 'Infinity', 'unknown', 'a', 'b', 'c', 'text', 'loop', 'changed', 'f', '() => 1'];
const binary = ['+', '+', '-', '*', '/', '%', '**', '==', '!=', '===', '!==', '<', '<=', '>', '>=', '&', '|', '^', '<<', '>>', '>>>', 'in', 'instanceof'];
const functions = ['Math.min', 'Math.max', 'Math.random', 'Math.floor', 'Math.f16round', 'Math.round', 'Math.abs', 'Math.ceil', 'Math.pow', 'Math.sqrt', 'Math.clz32', 'Math.imul', 'Math.sign', 'Math.trunc', 'Math.fround', 'Number', 'Number.isInteger', 'Number.isFinite', 'Number.isNaN', 'Number.isSafeInteger', 'Number.parseFloat', 'Number.parseInt', 'String', 'String.fromCharCode', 'String.fromCodePoint', 'BigInt', 'other', 'Math.nothing', 'parseInt'];

function expression(depth) {
	if (depth === 0) return pick(literals);
	const sub = () => `(${expression(random(depth))})`;
	switch (random(9)) {
		case 0: return `${sub()} ${pick(['&&', '||', '??'])} ${sub()}`;
		case 1: return `${pick(['-', '+', '!', '~', 'typeof ', 'void ', 'delete 1 + '])}${sub()}`;
		case 2: return `${sub()} ? ${sub()} : ${sub()}`;
		case 3: return `${pick(functions)}(${Array.from({ length: random(4) }, sub).join(', ')})`;
		case 4: return `\`x\${${sub()}}y\${${sub()}}\``;
		case 5: return pick(['Math.PI', 'Math.E', 'Math.LN2', 'Math.LN10', 'Math.SQRT2', 'Math.SQRT1_2', 'Math.LOG2E', 'Math.LOG10E', 'Math.TAU']);
		default: return `${sub()} ${pick(binary)} ${sub()}`;
	}
}

const script = `<script>const a = 5; const b = 'x' + a; const c = $state(a * 2); let text = \`\${b}!\`; let loop = loop + 1; let changed = 1; changed = 2; function f() {}</script>`;
const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const out = path.join(root, `out/values-${process.pid}`);
fs.mkdirSync(`${out}/in`, { recursive: true });
const files = [];
const expected = [];
const tests = [];

function describe(value) {
	if (typeof value === 'symbol') return value.description;
	const text = JSON.stringify(typeof value === 'string' ? value.toWellFormed() : String(value));
	return `${typeof value} ${text}`;
}

for (let made = 0; made < count; ) {
	const batch = [];
	for (let i = 0; i < 100; i++, made++) batch.push(expression(1 + random(3)));
	const source = `${script}${batch.map((text) => `{(${text})}`).join('')}`;
	compiler.reset({ warning: () => false, filename: undefined });
	const ast = parse(source);
	const root = new ScopeRoot();
	const module = create_scopes({ type: 'Program', body: [] }, root, false, null);
	const instance = create_scopes(ast.instance.content, root, true, module.scope);
	const template = create_scopes(ast.fragment, root, false, instance.scope);
	const scope = template.scopes.get(ast.fragment);
	expected.push(ast.fragment.nodes.map(({ expression }) => {
		const e = scope.evaluate(expression);
		const names = { 'negative zero': 'number "0" negative', unknown: 'unknown', number: 'any number', string: 'any string' };
		let line = [...e.values].map((value) => (typeof value === 'symbol' ? (value.description === 'string' && e.is_function ? 'any function' : names[value.description]) : describe(value)) + ', ').join('');
		if (e.is_known) line += ' known';
		if (e.is_defined) line += ' defined';
		if (e.is_string) line += ' string';
		if (e.is_number) line += ' number';
		if (e.is_function) line += ' function';
		return line;
	}));
	const file = `${out}/in/${files.length}.svelte`;
	fs.writeFileSync(file, source);
	files.push(file);
	tests.push(batch);
}

await runPhase('values', files, `${out}/results`);
let different = 0;
files.forEach((_, i) => {
	const ours = fs.readFileSync(`${out}/results/${i}`, 'utf8').split('\n').slice(1);
	// The two markers for a string and a function have the same name in Svelte. Half of a pair is
	// three bytes that are not UTF-8 in our output, and one replacement character in the other.
	const plain = (line) => line.replaceAll('any function', 'any string').replace(/\ufffd+/g, '\ufffd');
	tests[i].forEach((text, k) => {
		const line = (ours[k] ?? 'nothing').replace(/^\d+ /, '');
		if (plain(line) === plain(expected[i][k])) return;
		if (different++ < show) console.log(`${text}\n  ours:   ${line}\n  theirs: ${expected[i][k]}`);
	});
});
fs.rmSync(out, { recursive: true, force: true });
console.log(`${files.length * 100} expressions, ${different} different`);
process.exitCode = different ? 1 : 0;
