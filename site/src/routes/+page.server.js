import { compile } from 'blood-runes';
import first_example from '#lib/Example.svelte?raw';
import legacy from '#lib/examples/legacy.svelte?raw';
import snippet from '#lib/examples/snippet.svelte?raw';
import temperature from '#lib/examples/temperature.svelte?raw';
import wait from '#lib/examples/await.svelte?raw';
import numbers from '../../../docs/examples/Numbers.svelte?raw';
import { copyable, highlight } from '#lib/highlight.server.js';
import { peerDependencies } from '../../../npm/package.json';
import checking from '../../../docs/type-checking.md?raw';
import editors from '../../../docs/editors.md?raw';
import benchmark from '../../../bench/results.json';
import duel from '../../../bench/blood.json';

const config = (plugin, from) => copyable(`// vite.config.js
import { ${plugin} } from '${from}';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [${plugin}({ compiler })]
});`, 'js');

/** The numbers of the row of a table in the docs, so that this page can't say something else. */
function row(text, start) {
	const line = text.split('\n').find((line) => line.startsWith(`| ${start}`));
	if (!line) throw new Error(`The docs have no table with a row for ${start}`);
	return line.split('|').slice(2, -1).map((cell) => Number(cell.replaceAll(',', '').replace(' MB', '')));
}

function tools() {
	const [official, ours] = ['`svelte-check` 4', '**`runes check`**, `tsrs`'].map((start) => row(checking, start));
	const [server, lsp] = ['`svelte-language-server`', '**`runes lsp`**, `tsrs`'].map((start) => row(editors, start));
	return { immich: { svelte: official[0], runes: ours[0] }, windmill: { svelte: official[1], runes: ours[1] }, key: { svelte: server[0], runes: lsp[0] }, memory: { svelte: server[2], runes: lsp[2] } };
}

const example = first_example.trim();

export function load() {
	const compiled = (generate) => compile(example, { filename: 'App.svelte', generate, discloseVersion: false });
	const { js, css } = compiled('client');
	return {
		// the first one is there before any code has loaded
		examples: { 'State and lists': example, 'Derived values': temperature.trim(), Snippets: snippet.trim(), Await: wait.trim(), 'Svelte 4 syntax': legacy.trim() },
		// what the playground shows until something is changed
		// the text field over it takes the focus
		first: { source: highlight(example, 'svelte').replace(' tabindex="0"', ''), js: highlight(js.code, 'js'), server: highlight(compiled('server').js.code, 'js'), css: highlight(css.code, 'css') },
		install: copyable(`npm install -D blood-runes svelte@${peerDependencies.svelte}`, 'bash'),
		tools: tools(),
		check: copyable('npm install -D "@blood-runes/cli" tsrs\nnpx runes check', 'bash'),
		configs: { sveltekit: config('sveltekit', '@sveltejs/kit/vite'), vite: config('svelte', '@sveltejs/vite-plugin-svelte') },
		numbers: highlight(numbers.trim(), 'svelte').replace(' tabindex="0"', ''),
		// how many times as fast that one is in Blood
		numbers_speed: duel.results.numbers.plain / duel.results.numbers.blood,
		version: peerDependencies.svelte,
		benchmark
	};
}
