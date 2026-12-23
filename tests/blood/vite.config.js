import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { blood } from 'blood-runes/vite';
import { defineConfig } from 'vite';

export default defineConfig({ plugins: [blood(), svelte({ compiler })], logLevel: 'warn' });
