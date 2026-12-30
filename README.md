<h1>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
		<img src="assets/logo.svg" alt="Blood Runes" width="460">
	</picture>
</h1>

Blood Runes replaces `svelte/compiler` in a Vite or SvelteKit app. It is a port of the [Svelte 5](https://svelte.dev) compiler to [Blood](https://github.com/anomalyco/blood), a new typed language that compiles to native code and WebAssembly. It generates the same code as Svelte's compiler, byte for byte, in about a quarter of the time.

| | Svelte's compiler | Blood Runes |
|---|---:|---:|
| Compile 1,213 components | 3.3 s | 0.9 s |
| Build a Vite app with 695 components | 4.5 s | 2.3 s |

These are medians on a virtual machine with 4 threads of an Intel Xeon at 2.1 GHz, from [benchmarks you can run](docs/benchmarks.md). The components come from published libraries. A real app also contains other code, so it gains less, and in a small app you won't notice the difference.

It also has a type checker, a language server, and an experimental [formatter](docs/formatting.md) and [linter](docs/linting.md), in one native command:

| | Svelte's tools | `runes` |
|---|---:|---:|
| [Check the types](docs/type-checking.md) of an app with 2,239 components | 168 s | 3.6 s |
| [Show the errors in your editor](docs/editors.md) after a key, in an app with 412 components | 2.96 s | 0.04 s |

These are with `tsrs`, a port of TypeScript 7 to Rust. The linked pages have the details and the other combinations.

It supports one version of Svelte at a time, currently 5.63.0. [How it is tested](docs/checks.md) explains how we know that the output is the same.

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

With SvelteKit, write `sveltekit({ compiler })`. To switch back to Svelte's compiler, remove the option.

To check types, on Linux, macOS or Windows:

```bash
npm install -D "@blood-runes/cli" tsrs
npx runes check
```

You can also try it in the playground on [runes.vibes.dev](https://runes.vibes.dev/), which compiles in your browser.

## Documentation

- [Getting started](docs/getting-started.md)
- [Blood components](docs/blood-components.md), with `<script lang="blood">` (experimental)
- [Type checking](docs/type-checking.md), in the place of `svelte-check`
- [Linting](docs/linting.md), with the rules of `eslint-plugin-svelte` (experimental)
- [Editors](docs/editors.md): VS Code, Neovim and others
- [Formatting](docs/formatting.md), like Prettier with its plugin for Svelte (experimental)
- [The `runes` command](docs/command.md) and the [API](docs/api.md)
- [Questions](docs/questions.md), such as whether your build gets faster and how it compares with the Rust ports
- [Benchmarks](docs/benchmarks.md)
- [How it is tested](docs/checks.md)
- [Differences from Svelte](docs/differences.md)

[DESIGN.md](DESIGN.md) has the architecture and the plans, and [CONTRIBUTING.md](CONTRIBUTING.md) has the setup.

## What works

Every function of `svelte/compiler` is there, with every option: components with runes and in the syntax of Svelte 4, client and server output, source maps, scoped CSS, TypeScript, custom elements, hot reload, all errors and warnings, `parse`, `print`, `preprocess` and `migrate`. The package has no Svelte compiler inside and never falls back to it.

Components can also have [a script in Blood](docs/blood-components.md), which becomes WebAssembly. That is experimental.

## Licence

[MIT](LICENSE). This is a port of Svelte's compiler, so [Svelte's notice and those of the other projects it draws on](THIRD_PARTY_NOTICES.md) apply too. This is not an official Svelte or Blood project.
