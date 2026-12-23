# Getting started

A Svelte app has two parts from the `svelte` package. The **compiler** turns `.svelte` files into JavaScript when you build, and the **runtime** is the code those files import in the browser. Blood Runes replaces the compiler. The runtime stays, so your app still needs `svelte`.

## Can your app use it?

- **Your components use runes**, such as `$state`, `$derived` and `$props`. Components with `export let` or `$:` are in the older syntax and [need rewriting first](#components-in-the-older-syntax).
- **So do your component libraries.** Vite compiles them too. [Here is how to check](questions.md#will-my-component-library-work).
- **You can use Svelte 5.63.0**, exactly. The compiler and the runtime have to be the same version.
- **You can use version 7.4.0 or newer of `@sveltejs/vite-plugin-svelte`**, which needs Vite 8. Older ones don't have the `compiler` option. They only print `invalid plugin option` and go on with Svelte's compiler.
- **You have [Node](https://nodejs.org) 20 or newer.**

## Install it

```bash
npm install -D blood-runes svelte@5.63.0
```

If npm stops with `ERESOLVE`, your app asks for another version of `svelte`, or for an older `@sveltejs/vite-plugin-svelte`.

## With SvelteKit

```js
// vite.config.js
import { sveltekit } from '@sveltejs/kit/vite';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit({ compiler })]
});
```

This works in SvelteKit 3 and in the latest versions of SvelteKit 2. If your SvelteKit 2 app has a `svelte.config.js`, you can also put `vitePlugin: { compiler }` there.

## With Vite alone

```js
// vite.config.js
import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [svelte({ compiler })]
});
```

Then start your app as usual. Hot reload, error messages and source maps work as before.

## Your other tools

Only what goes through the Vite plugin uses Blood Runes: builds, the dev server, Vitest, and the components in Storybook. These have Svelte's compiler built into how they work. They run as before, and don't get faster:

- `svelte-check`, `eslint-plugin-svelte`, `prettier-plugin-svelte` and the editor extensions
- `svelte-package`
- Storybook, for the `.stories.svelte` files themselves
- SvelteKit and `@sveltejs/enhanced-img`, which read some CSS and markup with it

Both compilers give the same errors and warnings in runes mode, so these tools agree with your build. Set `compilerOptions: { runes: true }`, and `svelte-check` reports the old syntax that Blood Runes doesn't take.

## Going back

Take `compiler` out of the config, and the app uses Svelte's compiler again. Your components don't change.

## Components in the older syntax

`migrate` rewrites most of them. It is the same as Svelte's:

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { migrate } from 'blood-runes';

const file = 'src/Old.svelte';
const { code } = migrate(readFileSync(file, 'utf8'), { filename: file });
writeFileSync(file, code);
```

Where it isn't sure, it leaves a comment with `@migration-task` in the file.

## If something goes wrong

- **`legacy_export_invalid` or `legacy_reactive_statement_invalid`:** the file that the message names is in the older syntax. If it is in `node_modules`, look for a newer version of that library.
- **`legacy_mode_unsupported`:** the component or your config has `runes: false`.
- **`InternalError`:** that is a bug in Blood Runes. Please [report it](https://github.com/aewing/blood-runes/issues) with the component.

[What differs](differences.md) has the other exceptions. Without a bundler, [the `runes` command](command.md) compiles whole folders.
