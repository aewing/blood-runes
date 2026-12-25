# Editors

`runes lsp` is a language server for Svelte. It shows type errors, and errors and warnings of the compiler, as you type, and it answers hovers, completions, definitions, references and renames. It follows the same rules as [`runes check`](type-checking.md), so your editor and your CI agree. It also understands [components with Blood](blood-components.md), which other tools report as broken JavaScript.

It is young. [What it leaves out](#what-it-leaves-out) says whether it can replace the official extension for you.

## Set it up

You need two things, the same as for `runes check`:

- [the `runes` command](command.md#install-it), on your `PATH`. `npm install --global @blood-runes/cli` puts it there
- in your project, a TypeScript that is a native program: `npm install --save-dev tsrs`

You don't have to change your `tsconfig.json`.

### VS Code

The extension isn't in the marketplace yet. Build it from [the repository](https://github.com/aewing/blood-runes/tree/master/editors/vscode), and install the file:

```bash
cd editors/vscode
npm ci --ignore-scripts && node node_modules/esbuild/install.js
npm run package
code --install-extension blood-runes-*.vsix
```

Then disable "Svelte for VS Code" in that workspace. Otherwise you see each problem twice, and Blood as broken JavaScript. If `runes` isn't on your `PATH`, set `runes.path`.

### Neovim

For Neovim 0.11 or newer, put this into your `init.lua`:

```lua
vim.lsp.config('runes', {
  cmd = { 'runes', 'lsp' },
  filetypes = { 'svelte', 'typescript', 'javascript' },
  root_markers = { 'tsconfig.json', 'jsconfig.json' },
})
vim.lsp.enable('runes')
```

It can run next to another server for TypeScript. There it only adds the places in components.

### Other editors

Any editor with a client for language servers can start `runes lsp`, which talks over standard input and output. Use it for `.svelte` files. If you can, also use it for `.ts` and `.js` files, so that it knows about changes that you haven't saved.

## Options

| Option | What it does |
|---|---|
| `--typescript PACKAGE` | Which TypeScript to use, if there are several |
| `--compiler-warnings LIST` | Warnings to leave out or to treat as errors, such as `css_unused_selector:ignore,a11y_autofocus:error` |
| `--scripts` | Answer everything in `.ts` and `.js` files as well, for editors without another TypeScript server |

## How fast it is

Milliseconds in a component with 230 lines of [Immich](https://github.com/immich-app/immich), an app with 412 components, on a machine with 4 threads:

| Server | From a key to the problems | Completion | Memory |
|---|---:|---:|---:|
| `svelte-language-server` 0.19.3 | 2,960 | 39 | 1,550 MB |
| **`runes lsp`**, TypeScript 7.1 | 68 | 18 | 667 MB |
| **`runes lsp`**, `tsrs` | 37 | 17 | 323 MB |

The times are medians of 15. In a component with 756 lines, `runes lsp` with `tsrs` needs 45 for the problems and 20 for a completion, and the official server 3,068 and 60. The official server waits for a pause in your typing before it looks for problems, and that is part of its time.

After the start, the first types appear in 0.6 seconds with `tsrs`, and in 10.5 seconds with the official server. To repeat the measurement, run `node bench/editor.mjs PROJECT`.

## Components with Blood

- You see what the compiler finds while you type, such as something that Blood components don't support.
- Parents know the props. They get errors for wrong ones, and "go to definition" leads to the prop in the Blood script.
- The VS Code extension colours the script.

There are no types, hovers or completions inside of Blood code yet. Those errors come when it is built. Names of props can't be changed from a parent.

## What it leaves out

The official extension has these and `runes lsp` doesn't:

- **HTML and CSS.** There are no completions for tags and styles, no Emmet, and no renaming of tags. Attributes are completed, and so are their values where TypeScript knows them. Unused selectors and errors in the CSS are reported.
- **Formatting.** Use Prettier with `prettier-plugin-svelte`.
- **Quick fixes**, such as adding a missing import. Imports are added when you accept a completion.
- **Outline, folding and code lenses.** Editors fold by indentation without it.
- **Names after a colon**, as in `bind:`, `class:` and `on:`.
- **Your preprocessors**, as [in `runes check`](type-checking.md#what-it-leaves-out).

It also needs a `tsconfig.json` or `jsconfig.json`. Without one you only get what the compiler says.

## Only open projects that you trust

The server runs the TypeScript that is in the project's `node_modules`, and content mappers that its `tsconfig.json` names. In VS Code the extension stays off until you trust the folder.

## How it works

TypeScript 7 has a language server of its own, and it can read other kinds of files through a program that turns them into TypeScript. `runes lsp` starts that server with itself as this program, passes on what you type, and puts the answers into the terms of your component. To that it adds what the compiler finds.

Every pull request edits components without saving them, and [compares the problems with a new `runes check`](https://github.com/aewing/blood-runes/blob/master/tests/lsp.mjs) on the same text. It also asks the official server and this one [about every word of a small app](https://github.com/aewing/blood-runes/blob/master/tests/lsp-official.mjs), and [each difference is on record](https://github.com/aewing/blood-runes/blob/master/tests/lsp/differences.txt).
