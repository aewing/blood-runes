# blood-runes

A faster compiler for [Svelte 5](https://svelte.dev) components in runes mode. It takes the place of `svelte/compiler`, and gives the same code, styles, source maps, warnings and errors as version 5.63.0. A Vite build of 695 library components takes 2.2 seconds with it instead of 4.9.

It is a port of Svelte's compiler to [Blood](https://github.com/anomalyco/blood), in one WebAssembly file. Claude, Anthropic's coding agent, wrote it, starting from the JavaScript parser of [ichor](https://github.com/terror/ichor), and [every change is compared with Svelte's compiler](https://aewing.github.io/blood-runes/docs/checks/). Your app still needs the `svelte` package, in the same version, for the code that components import.

```bash
npm install -D blood-runes svelte@5.63.0
```

```js
// vite.config.js
import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [svelte({ compiler })]
});
```

With SvelteKit it is `sveltekit({ compiler })`. The [documentation](https://aewing.github.io/blood-runes/) has the rest, and a playground.

```js
import { compile } from 'blood-runes';

const { js, css, warnings } = compile('<h1>Hello</h1>', { generate: 'client' });
```

## What differs from Svelte's compiler

- **Always runes mode.** This goes for the components in your `node_modules` too. Svelte compiles a component without runes in legacy mode. Here every component is compiled as if `runes` were `true`, so `export let` and `$:` are errors. `migrate` rewrites most of those components. `runes: false` is the error `legacy_mode_unsupported`.
- **Casts like `(x: T)`** outside of parameters are an error, as in TypeScript. Svelte drops them or crashes.
- **Comments stay in place** in files with a line break other than `\n` or `\r\n`, such as a lone `\r`. Svelte drops them or moves them into other code.
- **Very deep nesting** is an error that says so.
- **Trees have no keys without a value.** Where Svelte's `parse` gives `index: undefined`, the key is missing here. As JSON the trees are the same.
- **`ast` in the result of `compile`** is made when it is first read.
- **A bug in the compiler** throws an `InternalError`, and the next call works again.

## Licence

MIT. This is a port of Svelte's compiler, so the notices in `THIRD_PARTY_NOTICES.md` apply too. It is not an official Svelte or Blood project.
