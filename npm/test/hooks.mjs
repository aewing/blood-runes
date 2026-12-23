// Makes `svelte/compiler` the checkout of Svelte in $SVELTE. usage: node --import ./npm/test/hooks.mjs --test npm/test
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const url = pathToFileURL(path.resolve(process.env.SVELTE ?? 'svelte', 'src/compiler/index.js')).href;
registerHooks({ resolve: (name, context, next) => (name === 'svelte/compiler' ? { url, shortCircuit: true } : next(name, context)) });
