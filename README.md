# Blood Runes

A port of the [Svelte 5](https://svelte.dev) compiler to [Blood](https://github.com/anomalyco/blood). The goal is the same JavaScript and CSS as the official compiler, byte for byte, from one WebAssembly module that plugs into existing Vite and SvelteKit apps.

**It compiles components for the browser, but there is no package to install yet.** Don't use it in an app.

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
| JavaScript source maps | Same mappings as Svelte. Merging them with the map of a preprocessor is in progress. |

The target is Svelte 5.63.0 in runes mode. Components in the older syntax will get a clear error. After the compiler come components with `<script lang="blood">` and other template languages.

## How it is checked

The official compiler decides what is right. Scripts in [`tests`](tests) run both compilers over the same files and compare trees, errors, positions and output.

[DESIGN.md](DESIGN.md) explains the plan, and [CONTRIBUTING.md](CONTRIBUTING.md) has the setup and commands.

## Licence

[MIT](LICENSE). This is a port of Svelte's compiler, so [Svelte's notice and those of the other projects it draws on](THIRD_PARTY_NOTICES.md) apply too. It is not an official Svelte or Blood project.
