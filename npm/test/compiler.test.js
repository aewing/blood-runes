import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { compile, compileModule, createCompiler, InternalError, parse, parseCss } from '../src/index.js';
import { BloodModule } from '../src/module.js';

const counter = '<script>let n = $state(0)</script><button onclick={() => n++}>{n}</button>';

test('compiles for the browser and the server', () => {
	assert.match(compile(counter, { filename: 'Counter.svelte' }).js.code, /svelte\/internal\/client/);
	assert.match(compile(counter, { generate: 'server' }).js.code, /svelte\/internal\/server/);
	assert.match(compileModule('export const n = $state(0)', { filename: 'n.svelte.js' }).js.code, /\$\.state|0/);
});

test('text in any language survives', () => {
	for (const text of ['héllo 🩸 日本語', '\ud800 alone', 'x'.repeat(1_000_000)]) {
		const { js } = compile(`<p>${text}</p>`, {});
		assert.ok(js.code.includes(text) || !text.isWellFormed());
	}
});

test('errors look like those of Svelte', () => {
	assert.throws(() => compile('<div>', { filename: 'A.svelte' }), {
		name: 'CompileError',
		code: 'element_unclosed',
		filename: 'A.svelte',
		position: [0, 1],
		start: { line: 1, column: 0, character: 0 }
	});
	assert.throws(() => compile('', { nonsense: 1 }), { code: 'options_unrecognised' });
	assert.throws(() => compile('<svelte:options runes={false} />', {}), { code: 'legacy_mode_unsupported' });
	assert.throws(() => compile('', { runes: false }), { code: 'legacy_mode_unsupported' });
	assert.throws(() => compile('<p></p>', { sourcemap: 'nonsense' }), SyntaxError);
});

test('cssHash can compile other components', () => {
	const styled = '<p>a</p><style>p { color: red }</style>';
	const { css } = compile(styled, { cssHash: ({ css, hash }) => `a${compile(styled, {}).css.code.length}-${hash(css)}` });
	assert.match(css.code, /p\.a\d+-\w+/);
	assert.throws(() => compile(styled, { cssHash: () => { throw new RangeError('mine'); } }), RangeError);
	assert.throws(() => compile(styled, { cssHash: () => '1 bad' }), { code: 'options_invalid_value' });
});

test('trees', () => {
	assert.equal(parse('<p>a</p>', { modern: true }).fragment.nodes[0].name, 'p');
	assert.equal(parse('<p>a</p>').html.children[0].name, 'p');
	assert.equal(parseCss('p { color: red }').children[0].type, 'Rule');
	assert.equal(compile('<p>a</p>', { modernAst: true }).ast.type, 'Root');
	assert.throws(() => parseCss('p {'), { name: 'CompileError' });
});

test('with fallback, Svelte takes what needs legacy mode', () => {
	const taken = [];
	const compiler = createCompiler({ fallback: true, onfallback: (filename, reason) => taken.push([filename, reason]) });
	const legacy = '<script>export let a = 1; $: b = a * 2;</script>{b}';
	assert.match(compiler.compile(legacy, { filename: 'Old.svelte' }).js.code, /legacy_pre_effect/);
	assert.equal(compiler.compile(counter, { filename: 'New.svelte' }).metadata.runes, true);
	assert.equal(compiler.compile('<svelte:options runes={false} />', { filename: 'Off.svelte', runes: true }).metadata.runes, false);
	assert.deepEqual(taken, [['Old.svelte', 'it needs legacy mode'], ['Off.svelte', 'it needs legacy mode']]);
	// an error that both have is thrown
	assert.throws(() => compiler.compile('<div>', {}), { code: 'element_unclosed' });
	assert.equal(taken.length, 2);
	assert.equal(typeof compiler.preprocess, 'function');
});

test('without fallback, components always have runes mode', () => {
	assert.equal(createCompiler().compile('<p>a</p>', {}).metadata.runes, true);
	assert.throws(() => createCompiler().compile('<script>export let a</script>', {}), { code: 'legacy_export_invalid' });
});

test('memory stays flat, and a failed call does not break the next', () => {
	const blood = new BloodModule(readFileSync(new URL('../dist/runes.wasm', import.meta.url)));
	const run = () => blood.call('runes_compile', [counter.repeat(1) + '<p>hello</p>'.repeat(500), '{"generate":"client"}']);
	for (let i = 0; i < 50; i++) run();
	const before = blood.memory;
	for (let i = 0; i < 1500; i++) run();
	assert.equal(blood.memory, before);
	assert.throws(() => blood.call('no_such_call', ['x']), InternalError);
	assert.ok(run().js.code);
});
