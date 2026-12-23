<h1>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
		<img src="assets/logo.svg" alt="Blood Runes" width="460">
	</picture>
</h1>

A port of the [Svelte 5](https://svelte.dev) compiler to [Blood](https://github.com/anomalyco/blood). The goal is the same JavaScript and CSS as the official compiler, byte for byte, from one WebAssembly module that plugs into existing Vite and SvelteKit apps.

**The compiler works, but it is new**, and has not been tried in many real apps. Its documentation is at [aewing.github.io/blood-runes](https://aewing.github.io/blood-runes/). On 1,213 components of published libraries it gives the same code as Svelte in [about a quarter of the time](docs/benchmarks.md).

| Part | State |
|---|---|
| JavaScript and TypeScript parser | Works. Same trees, errors and positions as Svelte's parser on the files compared so far. |
| JavaScript printer | Works. Same bytes as Svelte's printer, `esrap`, on the files compared so far. |
| Template parser | Works. Compared with Svelte's own test components. |
| Errors and warnings | Every message is generated from Svelte's source. |
| CSS | Works. Same output, class names, source maps and unused-selector warnings as Svelte. |
| Analysis | Works for components and modules. Same scopes, runes checks, errors and warnings as Svelte on its own test components. |
| Client output | Works for components and modules, with every compiler option. Same bytes as Svelte on its own test components. |
| Server output | Works for components and modules, with every compiler option. Same bytes as Svelte on its own test components. |
| Source maps | Same maps as Svelte for JavaScript and CSS, also merged with those of preprocessors. |
| Package | Everything that `svelte/compiler` exports, with the same options, results and errors. All of it is our own code: Svelte's compiler is neither used nor installed. |
| Command | `runes` compiles whole folders, in parallel, without Node. |
| Svelte's own tests | They pass with this compiler for every component in runes mode. The many tests about legacy mode still use Svelte's. |

The target is Svelte 5.63.0 in runes mode. Components in the older syntax get an error, and `migrate` can rewrite them. Apps still need the `svelte` package, in the same version, for its runtime: the code that a component needs in the browser. After the compiler come components with `<script lang="blood">` and other template languages.

## Try it

```bash
npm install -D blood-runes svelte@5.63.0
```

Then give it to the Vite plugin:

```js
// vite.config.js
import * as compiler from 'blood-runes';

export default defineConfig({
	plugins: [svelte({ compiler })]
});
```

With SvelteKit it is `sveltekit({ compiler })`. [Getting started](docs/getting-started.md) has all the steps, and [What differs](docs/differences.md) lists the exceptions. The other pages in [`docs`](docs) are about the [API](docs/api.md), the [command](docs/command.md), the [checks](docs/checks.md) and the [benchmarks](docs/benchmarks.md).

The command needs no app at all. Without `--out` it only shows errors and warnings:

```bash
blood build runes.cli.main --release -o out/runes
out/runes src --out dist
```

## How it is checked

The official compiler decides what is right. Scripts in [`tests`](tests) run both compilers over the same files and compare trees, errors, positions and output. Svelte's own tests then run the code that this compiler makes for components in runes mode.

[DESIGN.md](DESIGN.md) explains the plan, and [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and commands.

## Licence

[MIT](LICENSE). This is a port of Svelte's compiler, so [Svelte's notice and those of the other projects it draws on](THIRD_PARTY_NOTICES.md) apply too. It is not an official Svelte or Blood project.
