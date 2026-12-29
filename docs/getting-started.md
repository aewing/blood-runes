# Getting started

Setup takes one package and one option in your Vite config. Blood Runes only replaces Svelte's compiler, which turns `.svelte` files into JavaScript when you build. Your app still needs the `svelte` package for its runtime, the code that your components use in the browser.

## Before you start

You need:

- **Svelte 5.63.0.** The version has to match exactly, because compiled components call private functions of the runtime.
- **`@sveltejs/vite-plugin-svelte` 7.4.0 or newer**, which needs Vite 8. Older versions ignore the `compiler` option: they print `invalid plugin option` and carry on with Svelte's compiler.
- **[Node](https://nodejs.org) 20 or newer.**

Your components don't have to change. Runes work, and so does the Svelte 4 syntax with `export let` and `$:`, both in your own code and in the libraries you use.

## Install it

```bash
npm install -D blood-runes svelte@5.63.0
```

If npm stops with `ERESOLVE`, something in your app asks for a different version of `svelte`, or for an older `@sveltejs/vite-plugin-svelte`. Update that package first.

## Add it to SvelteKit

Import the compiler and pass it to the `sveltekit` plugin:

```js
// vite.config.js
import { sveltekit } from '@sveltejs/kit/vite';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit({ compiler })]
});
```

This works in SvelteKit 3 and the latest releases of SvelteKit 2. If your SvelteKit 2 app has a `svelte.config.js`, you can set `vitePlugin: { compiler }` there instead.

## Add it to Vite

Without SvelteKit, pass it to the `svelte` plugin:

```js
// vite.config.js
import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [svelte({ compiler })]
});
```

Now start your app as usual. Hot reload, error messages and source maps work as they did before.

## What gets faster

Anything that compiles components through the Vite plugin now uses Blood Runes: production builds, the dev server, Vitest, and the components you show in Storybook.

Other tools bring their own copy of Svelte's compiler. They keep working, but they don't get faster:

- `svelte-check`, which [`runes check`](type-checking.md) can replace
- the Svelte extension of your editor, which [`runes lsp`](editors.md) can replace
- `prettier-plugin-svelte`, which [`runes format`](formatting.md) can replace
- `eslint-plugin-svelte`
- `svelte-package`
- Storybook, when it reads the `.stories.svelte` files themselves
- SvelteKit and `@sveltejs/enhanced-img`, for some CSS and markup that they parse on their own

Both compilers report the same errors and warnings, so your editor and your build will still agree.

## Switch back

Remove `compiler` from the config, and your app uses Svelte's compiler again. Nothing in your components depends on Blood Runes.

## Move old components to runes

You don't have to, but Svelte has deprecated the Svelte 4 syntax, and Blood Runes shows the same warnings. `migrate` does most of the rewriting, just as Svelte's own does:

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { migrate } from 'blood-runes';

const file = 'src/Old.svelte';
const { code } = migrate(readFileSync(file, 'utf8'), { filename: file });
writeFileSync(file, code);
```

Where it can't decide, it leaves a `@migration-task` comment for you to resolve.

## If something goes wrong

- **`legacy_export_invalid` or `legacy_reactive_statement_invalid`** means that a component uses the Svelte 4 syntax in runes mode. Either the file mixes the two, or your config sets `runes: true`. The message names the file.
- **`InternalError`** is almost always a bug in Blood Runes. Please [report it](https://github.com/aewing/blood-runes/issues) and include the component.

The [differences from Svelte](differences.md) are listed on their own page. If you don't use a bundler, [the `runes` command](command.md) compiles whole folders.
