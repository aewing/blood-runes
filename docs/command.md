# The `runes` command

`runes` is a native program that compiles whole folders of components, on all the threads of the machine and without Node. You don't need it for an app with Vite or SvelteKit.

There is no download yet, so you have to build it, which needs [Blood and Clang](https://github.com/aewing/blood-runes/blob/master/CONTRIBUTING.md#setup):

```bash
blood build runes.cli.main --release -o out/runes
```

Without `--out` it writes nothing, and only shows errors and warnings:

```bash
out/runes src
```

With it, every file keeps its place in the folder:

```bash
out/runes src --out dist --sourcemap
```

In a folder, it takes `*.svelte`, `*.svelte.js` and `*.svelte.ts`, but nothing from `node_modules` or hidden folders. TypeScript is only taken out of components and `.svelte.ts` files, so other files are for your bundler.

## Options

| Option | What it does |
|---|---|
| `-o`, `--out DIR` | The folder for the results |
| `--server` | Compile for the server instead of the browser |
| `--dev` | Add the checks and names that help during development |
| `--sourcemap` | Write source maps next to the results |
| `--inject-css` | Put the CSS into the JavaScript |
| `--custom-element` | Make custom elements |
| `--runes` | Compile every component in runes mode, also those that show no sign of it |
| `--async` | Allow `await` in components |
| `--hmr` | Add the code for hot module replacement |
| `--tree-fragments` | Make DOM nodes one by one, for pages with a strict content security policy |
| `--custom-renderer MODULE` | Render with this module instead of to the DOM |
| `--namespace NAME` | `html`, `svg` or `mathml` |
| `--preserve-comments` | Keep HTML comments |
| `--preserve-whitespace` | Keep white space as it is written |
| `--hide-version` | Don't tell the page which version of Svelte it has |
| `--root DIR` | The folder that file names in the results are relative to |
| `-q`, `--quiet` | Don't show warnings |
| `--strict` | Fail if there are warnings |

The command ends with 0 if all went well, 1 if there were errors, and 2 if the arguments were wrong.
