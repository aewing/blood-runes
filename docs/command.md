# The `runes` command

`runes` is a native program that compiles whole folders of components, on all the threads of the machine and without Node. You don't need it for an app with Vite or SvelteKit.

[Releases](https://github.com/aewing/blood-runes/releases) after 0.1.0 have it for Linux (x64 and arm64) and for Macs with Apple silicon:

```bash
curl -fLO https://github.com/aewing/blood-runes/releases/latest/download/runes-linux-x64.tar.gz
tar -xzf runes-linux-x64.tar.gz runes
```

The other two are `runes-linux-arm64.tar.gz` and `runes-macos-arm64.tar.gz`. Linux needs glibc 2.28 or newer, so it doesn't run on Alpine. `gh attestation verify runes-linux-x64.tar.gz --repo aewing/blood-runes` checks that GitHub built the file from this repository.

You can also build it yourself, with [Blood and Clang](https://github.com/aewing/blood-runes/blob/master/CONTRIBUTING.md#setup):

```bash
blood build runes.cli.main --release -o runes
```

Without `--out` it writes nothing, and only shows errors and warnings:

```bash
./runes src
```

With it, every file keeps its place in the folder:

```bash
./runes src --out dist --sourcemap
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
| `-V`, `--version` | Show the version |

The command ends with 0 if all went well, 1 if there were errors, and 2 if the arguments were wrong.
