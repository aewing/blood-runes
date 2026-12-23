# Getting started

Blood Runes takes the place of `svelte/compiler` in an app with Svelte 5 in runes mode. The app keeps the `svelte` package, in version 5.63.0, for the code that components need while they run.

## Build it

There is no package on npm yet, so you build it once. You need [Node](https://nodejs.org) 20 or newer, Clang 21 or newer, and a `wasm-ld` that is at least as new as Clang. The `lld` package has it, and so do Rust toolchains.

```bash
git clone https://github.com/aewing/blood-runes
cd blood-runes
tools/setup.sh
export PATH="$HOME/.blood/bin:$PATH"
tools/build-wasm.sh
cd npm && npm pack
```

`tools/setup.sh` installs Blood 0.0.19 into `~/.blood`, and a copy of Svelte for the tests into `~/.cache/blood-runes`. The last command makes `blood-runes-0.0.0.tgz`, which any app can install:

```bash
npm install -D ../blood-runes/npm/blood-runes-0.0.0.tgz
npm install -D svelte@5.63.0
```

## With Vite

Give the compiler to the Svelte plugin:

```js
// vite.config.js
import { svelte } from '@sveltejs/vite-plugin-svelte';
import * as compiler from 'blood-runes';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [svelte({ compiler })]
});
```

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

This site is made that way: Blood Runes compiled every component of it, for the server and for your browser.

## Without a bundler

[The `runes` command](command.md) compiles whole folders, and needs no Node.

## Components in the older syntax

`export let` and `$:` need legacy mode, which Blood Runes does not have, so they are errors. To rewrite a component:

```js
import { migrate } from 'blood-runes';

const { code } = migrate(source, { filename: 'Old.svelte' });
```

Libraries in your `node_modules` that still use the older syntax can't be compiled. [What differs](differences.md) has the rest.
