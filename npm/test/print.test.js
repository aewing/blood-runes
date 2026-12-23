import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InternalError, parse, print } from '../src/index.js';

const reprint = (source, options) => print(parse(source, { modern: true }), options).code;

test('prints whole components', () => {
	const source = `<script lang="ts">
	// a comment
	let { a = 1 }: { a?: number } = $props();
</script>

{#each [1, 2] as n (n)}<p class="x {a}">{n}</p>{/each}

<style>
	p {
		color: red;
	}
</style>`;
	assert.equal(reprint(source), `<script lang="ts">
	// a comment
	let { a = 1 }: { a?: number } = $props();
</script>

{#each [1, 2] as n (n)}
	<p class="x {a}">{n}</p>
{/each}

<style>
	p {
		color: red;
	}
</style>`);
	assert.match(reprint(source, { indent: '  ' }), /\n {2}let/);
	assert.equal(reprint('<p>héllo 🩸 日本語</p>'), '<p>héllo 🩸 日本語</p>');
});

test('prints nodes made by hand', () => {
	const a = { type: 'Identifier', name: 'a' };
	const sum = { type: 'BinaryExpression', operator: '+', left: a, right: a };
	const product = { type: 'BinaryExpression', operator: '*', left: sum, right: { type: 'Literal', value: "it's" } };
	assert.equal(print(product).code, "(a + a) * 'it\\'s'");
	assert.equal(print({ type: 'ExpressionTag', expression: { type: 'Literal', value: /x/g } }).code, '{/x/g}');
	assert.equal(print({ type: 'Literal', value: 10n }).code, '10n');
	assert.equal(print({ type: 'Text', raw: 'alone: \ud800' }).code, 'alone: \ud800');
	assert.throws(() => print({ type: 'JSXText' }), { message: "Not implemented: JSXText (consider using 'esrap/languages/tsx')" });
	assert.throws(() => print({ type: 'Identifier' }), { message: "Can't print this `Identifier`, because its `name` is missing" });
});

test('maps the output to the source', () => {
	const { map } = print(parse('{ a   }', { modern: true }));
	assert.deepEqual({ ...map }, { version: 3, names: [], sources: [null], sourcesContent: [null], mappings: 'CAAE,CAAC' });
	assert.match(map.toUrl(), /^data:application\/json;charset=utf-8;base64,/);
});

test('functions can add comments', () => {
	const tree = parse('{a + b}', { modern: true });
	const seen = [];
	const { code } = print(tree, {
		getLeadingComments(node) {
			seen.push(node);
			return node.name === 'b' ? [{ type: 'Block', value: ' why ' }] : undefined;
		},
		getTrailingComments: (node) => (node.name === 'a' ? [{ type: 'Block', value: ' first ' }] : undefined)
	});
	assert.equal(code, '{a /* first */ + /* why */ b}');
	assert.equal(seen[0], tree);
});

test('comments in the types of a snippet are printed once', () => {
	const source = '<script lang="ts"></script>\n\n{#snippet a<T /* one */>(b: T)}{b}{/snippet}';
	assert.equal(reprint(source).split('one').length, 2);
	assert.throws(
		() => print({ ...parse(source, { modern: true }), fragment: { type: 'Fragment', nodes: [{ type: 'SnippetBlock', expression: { type: 'Identifier', name: 'a', end: 0 }, typeParams: 'T /*', parameters: [], body: { type: 'Fragment', nodes: [] } }] } }),
		{ name: 'CompileError', code: 'js_parse_error' }
	);
});

test('deep trees', () => {
	const a = { type: 'Identifier', name: 'a' };
	let node = a;
	for (let i = 0; i < 1000; i++) node = { type: 'BinaryExpression', operator: '+', left: node, right: a };
	assert.equal(print(node).code, Array(1001).fill('a').join(' + '));
	const endless = { type: 'AwaitExpression' };
	assert.throws(() => print(Object.assign(endless, { argument: endless })), InternalError);
	assert.equal(print(a).code, 'a');
});
