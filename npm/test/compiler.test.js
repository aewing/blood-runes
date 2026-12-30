import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile, compileModule, InternalError, migrate, parse, parseCss, print } from '../src/index.js';
import { BloodModule } from '../src/module.js';
import { load } from '../src/wasm.js';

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
	// The functions in `bind:` count as part of it.
	assert.throws(() => compile('<input bind:value={() => $state.get, (v) => v} />', {}), { code: 'rune_invalid_name', position: [7, 46] });
	// Types in the options are no reason to suggest `lang="ts"`.
	assert.throws(() => compile('<svelte:options customElement={{ extend: (c) => class extends c { public x = 1 } }} />', {}), {
		code: 'js_parse_error',
		message: 'Unexpected token\nhttps://svelte.dev/e/js_parse_error'
	});
	assert.throws(() => compile('<p></p>', { sourcemap: 'nonsense' }), SyntaxError);
});

test('errors can be copied, however many there were', () => {
	// V8 in Node 22 hides the message of an error once it has optimised a class like that of Svelte
	for (let i = 0; i < 20_000; i++) {
		try {
			compile('', { nonsense: 1 });
		} catch (error) {
			if (!{ ...error }.message) assert.fail(`error ${i} has no message`);
		}
	}
});

test('a comment that ignores warnings only counts for what follows it in its block', () => {
	const source = `<script>
	let a = $state(0);
	if (a) {
		// nothing
	} else {
		// svelte-ignore state_referenced_locally
	}
	console.log(a);
</script>`;
	assert.deepEqual(compile(source, {}).warnings.map(({ start }) => start.line), [3, 8]);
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

test('each component has runes mode or legacy mode', () => {
	const old = '<script>export let a = 1; $: b = a * 2;</script>{b}';
	const { js, metadata, warnings } = compile(old, {});
	assert.equal(metadata.runes, false);
	assert.match(js.code, /svelte\/internal\/flags\/legacy/);
	assert.deepEqual(warnings.map(({ code }) => code), ['legacy_mode_deprecated']);
	assert.throws(() => compile(old, { runes: true }), { code: 'legacy_export_invalid' });
	assert.throws(() => compile('<script>let a = 1; $: b = a;</script>', { runes: true }), { code: 'legacy_reactive_statement_invalid' });
	assert.equal(compile(counter, {}).metadata.runes, true);
	assert.equal(compile('<p>a</p>', {}).metadata.runes, false);
	assert.equal(compile('<p>a</p>', { runes: ({ filename }) => filename === 'A.svelte', filename: 'A.svelte' }).metadata.runes, true);
	assert.equal(compile('<svelte:options runes={false} />', { runes: true }).metadata.runes, false);
	assert.equal(compile('<svelte:options runes />', { runes: false }).metadata.runes, true);
});

test('deep nesting works, up to a point with a clear error', () => {
	const branches = (count) => `<script>let a;</script>{#if a}x${'{:else if a}x'.repeat(count)}{/if}`;
	assert.ok(compile(branches(500), {}).js.code);
	// The stack ends first for blocks, and what is deeper than 2,000 doesn't get that far.
	assert.throws(() => compile(`${'{#if 1}'.repeat(1900)}${'{/if}'.repeat(1900)}`, {}), { name: 'InternalError', message: /nested too deeply/ });
	assert.throws(() => compile(branches(50_000), {}), { name: 'CompileError', code: 'nested_too_deeply', message: /nested too deeply/ });
	assert.ok(compile(branches(5), {}).js.code);
});

test('memory stays flat, and a failed call does not break the next', () => {
	const blood = new BloodModule(load());
	const run = () => blood.call('runes_compile', [counter.repeat(1) + '<p>hello</p>'.repeat(500), '{"generate":"client"}']);
	for (let i = 0; i < 50; i++) run();
	const before = blood.memory;
	for (let i = 0; i < 1500; i++) run();
	assert.equal(blood.memory, before);
	assert.throws(() => blood.call('no_such_call', ['x']), InternalError);
	assert.ok(JSON.parse(run()).js.code);
});

test('old syntax becomes new, and what goes wrong is printed', (t) => {
	const error = t.mock.method(console, 'error', () => {});
	const log = t.mock.method(console, 'log', () => {});
	assert.deepEqual(migrate('<script>\n\texport let é;\n</script>\n\n<p on:click>{é}</p>', { filename: 'A.svelte' }), {
		code: `<script>\n\timport { createBubbler } from 'svelte/legacy';\n\n\tconst bubble = createBubbler();\n\tlet { é } = $props();\n</script>\n\n<p onclick={bubble('click')}>{é}</p>`
	});
	assert.equal(error.mock.callCount() + log.mock.callCount(), 0);
	assert.match(migrate('<p>{a b}</p>', { filename: 'A.svelte' }).code, /^<!-- @migration-task .*-->\n<p>\{a b\}<\/p>$/s);
	assert.equal(error.mock.calls[0].arguments[1].code, 'expected_token');
	assert.match(log.mock.calls[0].arguments[0], /`A\.svelte`/);
	// As in Svelte, only errors that come after parsing have the short name.
	const filename = `${process.cwd()}/src/A.svelte`;
	migrate('<p>{a b}</p>', { filename });
	migrate('<input bind:value={a + 1}>', { filename });
	assert.deepEqual(error.mock.calls.slice(1).map((call) => call.arguments[1].filename), [filename, 'src/A.svelte']);
});

test('works where a simulated browser has replaced the classes of Node', () => {
	const { Uint8Array, URL } = globalThis;
	globalThis.Uint8Array = class extends Uint8Array {};
	globalThis.URL = class {};
	try {
		assert.match(compile('<p>é</p>', { filename: 'é.svelte' }).js.code, /<p>é<\/p>/);
		assert.equal(print(parse('<p>é</p>', { modern: true })).code, '<p>é</p>');
	} finally {
		Object.assign(globalThis, { Uint8Array, URL });
	}
});

test('half of a character pair counts as one character in suggestions', () => {
	assert.throws(() => compile('<input bind:group\ud83d={a} />', {}), {
		code: 'bind_invalid_name',
		message: /Did you mean 'group'\?/
	});
});
