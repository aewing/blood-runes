import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import * as compiler from 'blood-runes';
import { blood } from 'blood-runes/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		// builds the examples of docs/blood-components.md
		blood(),
		// this site is compiled by the compiler that it is about
		sveltekit({ compiler, adapter: adapter({ fallback: '404.html' }), paths: { base: process.env.BASE_PATH ?? '' }, prerender: { entries: ['*'] } })
	],
	optimizeDeps: { exclude: ['blood-runes'] },
	// on the server it reads a file next to its code, so it can't be moved into a bundle
	ssr: { external: ['blood-runes'] },
	build: { target: 'es2022' },
	// the documents, the package and the results of the benchmark are outside this folder
	server: { fs: { allow: ['..'] } }
});
