<h1>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
		<img src="assets/logo.svg" alt="Blood Runes" width="460">
	</picture>
</h1>

Blood Runes compiles [Svelte 5](https://svelte.dev) components. It is a port of Svelte's own compiler to [Blood](https://github.com/anomalyco/blood), a new systems language, and it takes the place of `svelte/compiler` in a Vite or SvelteKit app. The code it generates is the same as Svelte's, byte for byte.

| | Svelte's compiler | Blood Runes |
|---|---:|---:|
| Compile 1,213 components | 3.3 s | 0.9 s |
| Build a Vite app with 695 components | 4.5 s | 2.3 s |

These are medians on a virtual machine with 4 threads of an Intel Xeon at 2.1 GHz, from [benchmarks you can run](docs/benchmarks.md). The components are those of published libraries. A real app also has other code, so it gains less, and in a small one you won't notice the difference.

**Before you try it:**

- It follows one version of Svelte at a time, now 5.63.0.
- It is days old. The first commit is from 22 December 2026, and we know of no app that uses it in production.
- Claude, Anthropic's coding agent, wrote the code, directed by a person. Only the JavaScript parser started from another project, [ichor](https://github.com/terror/ichor). [How we know that it works](docs/questions.md#how-can-code-written-by-ai-be-trusted) explains what checks it.

## Try it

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

With SvelteKit, write `sveltekit({ compiler })`. To go back to Svelte's compiler, take the option out again.

There is a playground on [the site](https://runes.vibes.dev/), which compiles in your browser.

## Documentation

- [Getting started](docs/getting-started.md)
- [Blood components](docs/blood-components.md): `<script lang="blood">`, experimental
- [Questions](docs/questions.md): why it exists, and how it compares with the ports in Rust
- [What differs](docs/differences.md) from Svelte's compiler
- [How it is checked](docs/checks.md)
- [Benchmarks](docs/benchmarks.md)
- [API](docs/api.md) and [the `runes` command](docs/command.md)

[DESIGN.md](DESIGN.md) has the architecture and the plans, and [CONTRIBUTING.md](CONTRIBUTING.md) has the setup.

## What works

Every function of `svelte/compiler` is there, with every option: components with runes and in the syntax of Svelte 4, client and server output, source maps, scoped CSS, TypeScript, custom elements, hot reload, all errors and warnings, `parse`, `print`, `preprocess` and `migrate`. The package has no Svelte compiler inside and never falls back to it.

Components can also have [a script in Blood](docs/blood-components.md), which becomes WebAssembly. That is experimental.

## Licence

[MIT](LICENSE). This is a port of Svelte's compiler, so [Svelte's notice and those of the other projects it draws on](THIRD_PARTY_NOTICES.md) apply too. This is not an official Svelte or Blood project.
