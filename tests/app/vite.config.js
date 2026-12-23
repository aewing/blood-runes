import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vite';

const compiler = process.env.COMPILER === 'blood-runes' ? await import('../../npm/src/index.js') : undefined;

export default defineConfig({
	plugins: [
		mdsvex(),
		sveltekit({
			...(compiler && { compiler }),
			adapter: adapter(),
			prerender: { entries: ['*'] },
			extensions: ['.svelte', '.svx'],
			preprocess: vitePreprocess({ script: true }),
			// Svelte's compiler would otherwise use legacy mode for components without runes
			compilerOptions: { runes: true, experimental: { async: true } },
			version: { name: 'test' }
		})
	],
	build: { sourcemap: true }
});
