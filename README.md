# Blood Runes

A port of the [Svelte 5](https://svelte.dev) compiler to [Blood](https://github.com/anomalyco/blood). The goal is the same JavaScript and CSS as the official compiler, byte for byte, from one WebAssembly module that plugs into existing Vite and SvelteKit apps.

**The compiler works, but there is no package on npm yet**, and it has not been tried in many real apps.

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
| Package | `compile`, `compileModule`, `parse`, `parseCss` and `print` with the options, results and errors of `svelte/compiler`. `migrate`, `preprocess` and the Svelte 4 form of the tree still come from Svelte. |
| Svelte's own tests | They pass with this compiler in place of Svelte's. |

The target is Svelte 5.63.0 in runes mode. Components in the older syntax get an error, or go to Svelte's own compiler when `fallback` is on. After the compiler come components with `<script lang="blood">` and other template languages.

## How it is checked

The official compiler decides what is right. Scripts in [`tests`](tests) run both compilers over the same files and compare trees, errors, positions and output. Svelte's own tests then run the code that this compiler makes.

[DESIGN.md](DESIGN.md) explains the plan, and [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and commands.

## Licence

[MIT](LICENSE). This is a port of Svelte's compiler, so [Svelte's notice and those of the other projects it draws on](THIRD_PARTY_NOTICES.md) apply too. It is not an official Svelte or Blood project.
