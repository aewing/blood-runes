// Components with Blood, as far as the compiler goes: what it can't do, and where things are in the file.
// The programs run in the tests in `tests/blood`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile, parse } from '../src/index.js';

const wrap = (script, template = '') => `<script lang="blood">\n${script}\n</script>\n${template}`;
const state = 'let count: i64 = $state(0)\nlet items: Vec<i64> = $state([1])\nlet double: i64 = $derived(count * 2)\nfn add() { count += 1 }';

/** The error of a component: its code, and the text it marks. The first line of the message has to fit. */
function fails(source, marked, message, code = 'blood_unsupported') {
	assert.throws(
		() => compile(source, { filename: 'App.svelte' }),
		(error) => {
			assert.equal(error.name, 'CompileError', error.stack);
			assert.match(error.message, message, source);
			assert.equal(source.slice(...error.position), marked, `${error.message}\n${source}`);
			assert.equal(error.code, code, error.message);
			return true;
		},
		source
	);
}

const unsupported = {
	'let { a, ...rest }: { a: i64 } = $props()': ['...rest', /rest of the props/],
	'let all: i64 = $props()': ['$props()', /Take the props apart/],
	'let { on }: { on: () -> i64 } = $props()': ['on', /can't return a value/],
	'let { on = 1 }: { on: () -> () } = $props()': ['on', /can't have a default/],
	'let { a = $bindable([1]) }: { a: Vec<i64> } = $props()': ['[1]', /default of a bindable prop/],
	'let a: i64 = $state.raw(1)': ['$state.raw(1)', /never wrapped in a proxy/],
	'let a: i64 = $derived.by({ 1 })': ['$derived.by({ 1 })', /can hold a block/],
	'let a: str = $props.id()': ['$props.id()', /Take the props apart/],
	'$inspect(1)': ['$inspect', /Use an effect/],
	'$effect.root { }': ['$effect.root', /Only `\$effect` and/],
	'export let a: i64 = 1': ['export', /can't export/],
	"import type { A } from 'a'": ["import type { A } from 'a'", /TypeScript type/],
	'service A { }': ['service', /import a function/],
	[`import { get } from 'a'\n${state}\nlet b: i64 = $derived(get())`]: ['get', /it can't give a value/],
	[`import { get } from 'a'\n${state}\nfn b() { let c = get }`]: ['get', /can only call it/],
	[`${state}\nfn b() { items.for_each(add) }`]: ['add', /only be called, not passed on/],
	[`struct A { b: i64 }\n${state}\nfn A.c(a: A) -> i64 { a.b + count }`]: ['A.c', /method can't use the state/]
};

const invalid = {
	'let a = $state(items())': ['a', /needs a type/],
	'let a = $derived(1)': ['a', /`a` needs a type/],
	'let a: i64 = $state()': ['$state()', /needs a first value/],
	'let a: i64 = $state(1)\nlet a: i64 = $state(1)': ['a', /already defined/],
	'let runes_a: i64 = 1': ['runes_a', /generated code/],
	'let str: i64 = 1': ['str', /something else already/],
	'let { a } = $props()': ['let { a }', /need types/],
	'let { a }: { b: i64 } = $props()': ['a', /doesn't have `a`/],
	'let { a }: Props = $props()': ['Props', /No struct `Props`/],
	'count += 1': ['count', /Only definitions can be here/],
	'$effect(() => {})': ['$effect', /block without an arrow/],
	"let a: i64 = 1\nimport b from 'b'": ['import', /before the rest/],
	"let a: str = $state('text')": ["'", /double quotes/],
	'fn a() { (1 }': ['(', /never closed/],
	'let a: str = "text': ['"', /never closed/],
	'let a: i64 = $derived(b)\nlet b: i64 = $derived(a)': ['a', /depends on itself/],
	'let b: i64 = $derived(b + 1)': ['b', /depends on itself/],
	'let a: i64 = $state(b)\nlet b: i64 = $state(1)': ['b', /has no value yet/],
	'let a: i64 = $state(1)\nlet c: i64 = $derived(a)\nlet b: i64 = $state(c)': ['c', /can't use a `\$derived`/],
	[`${state}\nlet b: i64 = $derived({ count += 1; 1 })`]: ['count', /can't change in `\$derived`/],
	[`${state}\nfn b() -> i64 { add(); 1 }\nlet c: i64 = $derived(b())`]: ['b', /changes the state/],
	[`${state}\nfn b() { double = 1 }`]: ['double', /is derived/],
	'let next: i64 = 1\nlet c: i64 = $derived(next)\nfn b() { next += 1 }': ['next', /would not notice/]
};

const templates = {
	'{#await count}{/await}': ['#await', /no promises/],
	'{@debug count}': ['@debug', /Use an effect/],
	'<p {...count}></p>': ['...', /can't be spread/],
	'{let a = 1}': ['let', /Use `{@const/],
	'<svelte:component this={count} />': ['<svelte:component', /Use `{#if}`/],
	'<slot />': ['<slot', /`Snippet`/],
	'<p on:click={add}></p>': ['on:click={add}', /Use `onclick`/],
	'<p bind:this={count}></p>': ['bind:this={count}', /can't hold an element/],
	'<input type="radio" bind:group={count} />': ['bind:group={count}', /doesn't work with Blood yet/],
	'<input bind:value={() => count, (v) => count = v} />': ['bind:value={() => count, (v) => count = v}', /pair of functions/],
	'{@attach count}': undefined,
	'<p {@attach count}></p>': ['count', /name of an imported function/],
	'<p onkeydown={(e) => save(e)}></p>': ['e', /single values of an event/],
	'<p onkeydown={(e) => add2(e.view)}></p>': ['e.view', /single values of an event/],
	'{#each items.clone() as item}<p onclick={() => { item = 1 }}></p>{/each}': ['item', /goes through a variable/],
	'{#snippet a(b: i64 = 1)}{/snippet}': ['b: i64 = 1', /can't have a default/],
	'<svelte:options customElement="a-b" />': ['<svelte:options customElement="a-b" />', /custom element/]
};

const wrong_templates = {
	'{count = 1}': ['count', /can't change in the template/],
	'{add()}': ['add', /changes the state/],
	'<p onclick={add()}></p>': ['add()', /name of a function, or an arrow/],
	'<p title={() => add()}></p>': ['() => add()', /A function can't be a value/],
	'<p onclick={(a: i64, b) => add()}></p>': ['b', /needs a type/],
	'{#snippet a(b)}{/snippet}': ['b', /need types/],
	'<p use:tip></p>': ['tip', /has to be imported/],
	'<input bind:value={count + 1} />': ['count + 1', /can be bound/],
	'<input bind:value={double} />': ['double', /can be bound/],
	'{}': ['}', /Blood code is missing/],
	'{count': ['{', /never closed/],
	'{#each items}{:else}{/each}{#each items as }{/each}': ['items as', /`{#each list as item}`/],
	'{@render count()}': ['count', /is not a snippet/]
};

test('what a script can not have', () => {
	for (const [script, [marked, message]] of Object.entries(unsupported)) fails(wrap(script), marked, message);
	for (const [script, [marked, message]] of Object.entries(invalid)) fails(wrap(script), marked, message, 'blood_invalid');
});

test('what a template can not have', () => {
	for (const [template, expected] of Object.entries(templates)) if (expected) fails(wrap(state, template), ...expected);
	for (const [template, expected] of Object.entries(wrong_templates)) fails(wrap(state, template), ...expected, 'blood_invalid');
});

test('where the script can be', () => {
	fails('<script module lang="blood"></script>', '<script module lang="blood">', /can't be Blood/);
	fails('<script lang="ts" module></script><script lang="blood"></script>', '<script lang="ts" module>', /plain JavaScript/);
	assert.throws(() => parse(wrap(state)), { code: 'blood_unsupported' });
	assert.throws(() => compile(wrap(state), { customElement: true, filename: 'App.svelte' }), { code: 'blood_unsupported' });
	const { js } = compile(`<script module>export const a = 1;</script>${wrap(state, '{count}')}`, { filename: 'App.svelte' });
	assert.match(js.code, /export const a = 1/);
});

test('errors and warnings of the template are at their place', () => {
	const source = wrap(state, '<p>{count} {double} {count * 2 + double}</p>\n<img src="{count}.png">\n{#if count > 1}<b>{/if}');
	assert.throws(
		() => compile(source, { filename: 'App.svelte' }),
		(error) => error.code === 'block_unexpected_close' || (assert.equal(source.slice(error.position[0]).slice(0, 5), '{/if}'), true)
	);
	const fine = source.replace('<b>{/if}', '{/if}');
	const { warnings } = compile(fine, { filename: 'App.svelte' });
	const [image] = warnings.filter(({ code }) => code === 'a11y_missing_attribute');
	assert.equal(fine.slice(...image.position), '<img src="{count}.png">');
	assert.equal(image.start.line, 8);
	assert.match(image.frame, /8: <img src/);
});

test('source maps and development output point into the file', () => {
	const source = wrap(state, '<p title="a {count}">{double}</p>\n<div>\n\t<button onclick={add}>text</button>\n</div>');
	const { js, blood } = compile(source, { filename: 'App.svelte', dev: true });
	assert.deepEqual(js.map.sources, ['App.svelte']);
	assert.deepEqual(js.map.sourcesContent, [source]);
	// the line and column of each element
	assert.match(js.code, /add_locations\(.*\[\[7, 0\], \[8, 0, \[\[9, 1\]\]\]\]/s);
	assert.match(blood.code, /^namespace runes_component/);
	assert.match(blood.name, /^[0-9a-f]{16}$/);
	assert.equal(blood.name, compile(source, { filename: 'Other.svelte' }).blood.name);
});

test('ordinary components have nothing of this', () => {
	const result = compile('<script>let blood = "lang=\\"blood\\""</script>{blood}', { filename: 'App.svelte' });
	assert.equal('blood' in result, false);
	assert.doesNotMatch(result.js.code, /blood-runes/);
});
