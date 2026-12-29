# The `runes` command

`runes` is a native program that compiles whole folders of components. It uses every CPU thread and doesn't need Node. If your app uses Vite or SvelteKit, you don't need it to build. It also [checks types](type-checking.md), many times as fast as `svelte-check`, [formats components](formatting.md) like Prettier, [lints them](linting.md), and [shows problems in your editor](editors.md).

## Install it

```bash
npm install --save-dev "@blood-runes/cli"
npx runes --version
```

This gets the program for Linux on x64 and arm64, Windows on x64, or Macs with Apple silicon or Intel. PowerShell needs the quotes. It runs on any Linux, also Alpine, and on a Mac from macOS 15. It is a package of its own, because it works with any version of Svelte 5, while `blood-runes` needs an exact one.

## Download it

You don't need npm or Node. [Each release](https://github.com/aewing/blood-runes/releases) has a build for Linux on x64 and arm64, Windows on x64, and Macs with Apple silicon or Intel. This gets the one for Linux on x64:

```bash
curl -fLO https://github.com/aewing/blood-runes/releases/latest/download/runes-linux-x64.tar.gz
tar -xzf runes-linux-x64.tar.gz runes
```

The others are called `runes-linux-arm64.tar.gz`, `runes-macos-arm64.tar.gz` for Apple silicon and `runes-macos-x64.tar.gz` for Intel. Those for Alpine are `runes-linux-x64-musl.tar.gz` and `runes-linux-arm64-musl.tar.gz`. They need no C library, so they also run on a Linux with a glibc older than 2.28, but take 1.2 to 1.3 times as long to compile a folder. On Windows 10 or 11, run this in PowerShell:

```powershell
curl.exe -fLO https://github.com/aewing/blood-runes/releases/latest/download/runes-windows-x64.zip
Expand-Archive runes-windows-x64.zip -DestinationPath .
.\runes.exe --version
```

To verify that GitHub built the file from this repository, run:

```bash
gh attestation verify runes-linux-x64.tar.gz --repo aewing/blood-runes
```

You can also build the command yourself, once you have [Blood and Clang](https://github.com/aewing/blood-runes/blob/master/CONTRIBUTING.md#setup):

```bash
blood build runes.cli.main --release -o runes
```

On Alpine, `runes lsp` doesn't check types in the scripts of [components with Blood](blood-components.md), because Blood itself doesn't run there.

## Compile a folder

These examples have the program in the current folder. With npm, write `npx runes` for `./runes`, and on Windows without npm `.\runes.exe`.

Give it a folder, and it reports errors and warnings without writing anything:

```bash
./runes src
```

Add `--out` to write the results. Each file keeps its place in the folder structure:

```bash
./runes src --out dist --sourcemap
```

It picks up `*.svelte`, `*.svelte.js` and `*.svelte.ts`, and skips `node_modules` and hidden folders. It removes TypeScript from those files only, so ordinary `.ts` files still need your bundler.

## Options

| Option | What it does |
|---|---|
| `-o`, `--out DIR` | Write the results to this folder |
| `--server` | Compile for the server instead of the browser |
| `--dev` | Add the checks and names that help during development |
| `--sourcemap` | Write source maps next to the results |
| `--inject-css` | Put the CSS into the JavaScript instead of a separate file |
| `--custom-element` | Compile to custom elements |
| `--runes` | Use runes mode for every component, even those without runes |
| `--async` | Allow `await` in components |
| `--hmr` | Add the code for hot module replacement |
| `--tree-fragments` | Create DOM nodes one by one, for pages with a strict content security policy |
| `--custom-renderer MODULE` | Render with this module instead of to the DOM |
| `--namespace NAME` | `html`, `svg` or `mathml` |
| `--preserve-comments` | Keep HTML comments |
| `--preserve-whitespace` | Keep white space as written |
| `--hide-version` | Don't tell the page which version of Svelte it uses |
| `--root DIR` | Make file names in the results relative to this folder |
| `-q`, `--quiet` | Hide warnings |
| `--strict` | Fail if there are warnings |
| `-V`, `--version` | Show the version |

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Everything compiled |
| 1 | There were errors, or warnings with `--strict` |
| 2 | The arguments were wrong |
