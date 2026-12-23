import { compile } from 'blood-runes';
import example from '#lib/Example.svelte?raw';
import { highlight } from '#lib/highlight.server.js';
import benchmark from '../../../bench/results.json';

export function load() {
	const compiled = (generate) => compile(example, { filename: 'App.svelte', generate, discloseVersion: false });
	const { js, css } = compiled('client');
	return {
		example,
		// what the playground shows until something is changed
		first: { source: highlight(example, 'svelte'), js: highlight(js.code, 'js'), server: highlight(compiled('server').js.code, 'js'), css: highlight(css.code, 'css') },
		benchmark
	};
}
