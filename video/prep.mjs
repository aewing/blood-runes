import fs from 'node:fs';
const { highlight } = await import('./hl.mjs');
const ours = await import(process.argv[2] + '/node_modules/blood-runes/src/index.js');
const svelte = await import(process.argv[2] + '/node_modules/svelte/src/compiler/index.js');
const src = fs.readFileSync('/home/user/blood-runes/docs/examples/Numbers.svelte', 'utf8');
const plain = `<script>
	let { rows, onpick } = $props();
	let query = $state('');
	let open = $state(false);
	const found = $derived(rows.filter((row) => row.name.includes(query)));
</script>

<input bind:value={query} placeholder="search" />
<button onclick={() => (open = !open)}>{open ? 'less' : 'more'}</button>
{#each found as row, i (row.id)}
	<li class:first={i === 0} onclick={() => onpick(row)}>
		{row.name}
		{#if open}<p>{row.text}</p>{/if}
	</li>
{:else}
	<p>nothing for {query}</p>
{/each}

<style>
	li { color: red; }
	.first { font-weight: bold; }
</style>`;
const a = ours.compile(plain, { filename: 'List.svelte' }), b = svelte.compile(plain, { filename: 'List.svelte' });
console.log('same js', a.js.code === b.js.code, 'same css', a.css.code === b.css.code, a.js.code.length, 'lines', a.js.code.split('\n').length);
const res = JSON.parse(fs.readFileSync('/home/user/blood-runes/bench/results.json'));
console.log(JSON.stringify(res.about), Object.fromEntries(Object.entries(res.results).map(([k, v]) => [k, [v.svelte?.median, v.runes?.median]])));
const cut = src.split('\n');
const from = cut.findIndex((l) => l.includes('fn summarize'));
const inner = (h) => h.slice(h.indexOf('<code>') + 6, h.lastIndexOf('</code>'));
const blood = '<script lang="blood">\n' + cut.slice(from, cut.findIndex((l, i) => i > from && l === '\t}') + 1).join('\n') + '\n</script>';
console.log(blood);
const cart = fs.readFileSync('demo/src/Cart.svelte', 'utf8').trimEnd();
fs.writeFileSync('f/data.js', 'window.DATA=' + JSON.stringify({ out: inner(highlight(a.js.code, 'js')), cart: inner(highlight(cart, 'svelte')), blood: inner(highlight(blood, 'svelte')), logo: fs.readFileSync('f/logo-dark.svg', 'utf8'), client: { svelte: res.results.client.svelte.median, runes: res.results.client.runes.median, files: res.about.files } }));
