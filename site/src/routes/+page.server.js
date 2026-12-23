import { compile } from 'blood-runes';
import first_example from '#lib/Example.svelte?raw';
import legacy from '#lib/examples/legacy.svelte?raw';
import snippet from '#lib/examples/snippet.svelte?raw';
import temperature from '#lib/examples/temperature.svelte?raw';
import wait from '#lib/examples/await.svelte?raw';
import { copyable, highlight } from '#lib/highlight.server.js';
import { peerDependencies } from '../../../npm/package.json';
import benchmark from '../../../bench/results.json';

const config = `// vite.config.js
import { sveltekit } from '@sveltejs/kit/vite';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit({ compiler })]
});`;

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
		config: copyable(config, 'js'),
		version: peerDependencies.svelte,
		benchmark
	};
}
