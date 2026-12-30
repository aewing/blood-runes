# Editors

`runes lsp` is a language server for Svelte. It shows type errors, and errors and warnings of the compiler, as you type, and it answers hovers, completions, definitions, references, renames and quick fixes. It follows the same rules as [`runes check`](type-checking.md), so your editor and your CI agree. It also understands [components with Blood](blood-components.md), which other tools report as broken JavaScript.

It is young. [What it leaves out](#what-it-leaves-out) says whether it can replace the official extension for you.

## Set it up

It runs on Linux, macOS and Windows. Your project needs the same two packages as for `runes check`, and no change to its `tsconfig.json`:

```bash
npm install --save-dev "@blood-runes/cli" tsrs
```

VS Code finds the command there. For other editors it has to be on your `PATH`, where `npm install --global @blood-runes/cli` puts it, or [another way to install it](command.md#install-it).

### VS Code

The extension isn't in the marketplace yet. [Download it](https://github.com/aewing/blood-runes/releases/latest/download/blood-runes-vscode.vsix), and install the file with "Extensions: Install from VSIX…" from the command palette, or in a terminal:

```bash
code --install-extension blood-runes-vscode.vsix
```

VS Code doesn't update it on its own, so get the new file when you update `runes`. Editors that are made from VS Code, such as Cursor and VSCodium, take the same file.

Then disable "Svelte for VS Code" in that workspace. Otherwise you see each problem twice, and Blood as broken JavaScript. The extension starts the `runes` in your project's `node_modules`, or else the one on your `PATH`. `runes.path` can name another.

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
| `--blood PATH` | Which Blood to use for [Blood code](#components-with-blood). Without this it is `blood` on the `PATH`, or the one in `~/.blood` |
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

## What you get

- **Problems**, the same as in `runes check`, with quick fixes: missing imports, and a comment that turns off a warning.
- **Lint problems**, the same as in [`runes lint`](linting.md), in projects that have a `runes-lint.json`. Quick fixes repair them or turn a rule off for a line or an element. `source.fixAll.runes` repairs a whole file, so your editor can do it on save. Rules that need types only run on the command line.
- **Completions** in scripts and expressions with imports, for elements, components, props and attributes, after `bind:`, `class:`, `style:`, `on:`, `use:` and the like, for blocks, and in styles.
- **Hovers, definitions, references and renames** across components and scripts, also for `$store` and for `{name}` in a tag.
- **Explanations** of elements, attributes, selectors, properties and Svelte's own blocks, with a link to MDN or Svelte's docs. A hover over a selector shows its specificity, and one over a variable of CSS its values.
- **Colours** in styles, with the editor's colour picker.
- **Tags** that change together, an outline, and folding.
- **Formatting** like Prettier, with the settings of your project. It is [experimental](formatting.md).
- In VS Code also Emmet, and the end of a tag when you type its `>`.

## Components with Blood

They need [Blood itself](blood-components.md#what-you-need), as building them does.

- You see type errors in Blood code while you type, next to what the compiler finds. `runes check` leaves these to the build.
- Hovers show the types of props, state, functions and Blood's own library. "Go to definition" leads to what the script defines.
- Completions know the names around, and after a dot the fields and methods of the value.
- Parents know the props. They get errors for wrong ones, and "go to definition" leads to the prop in the Blood script.
- The VS Code extension colours the script.

An error needs about 160 ms after a key, and Blood takes 170 MB of memory. Variables inside a function have no hovers, because Blood's language server doesn't tell their types.

### References and renames

"Find references" works for everything that a component defines, and lists its uses in other files too. That part can be incomplete: what is in an object, in `import.meta.glob` or in the files of another tool isn't found.

A rename changes every use, or nothing. So only names that stay inside of the component's Blood code can have another one:

| Renamed | Refused |
|---|---|
| Variables, functions, parameters, and names from the template such as those of `{#each}` | The name of a prop for others. The variable that it has inside can be renamed: `{ size }` becomes `{ size: width }` |
| Snippets of the component's own | Snippets that a component gets between its tags |
| The local name of an import: `{ save }` becomes `{ save as store }` | What another file exports |
| Types with their fields, variants and functions | Fields and variants of a type whose values go to JavaScript or come from there, as in a prop or a call of an imported function |
| | Types that derive anything besides `Copy`, `Eq`, `Ord` and `Hash`, because `Show`, `std.Json` and others put their names in texts |

For a refused name, use "Find references", and change the uses by hand.

A field also needs a component without errors in its Blood code. Blood checks each result before you get it, which takes 90 to 170 ms for a variable and 220 to 320 ms for a field on four threads of an Intel Xeon at 2.1 GHz. On a slower or busy machine it can be a second. If Blood doesn't answer for ten seconds, there is no rename.

A rename that starts in TypeScript or JavaScript works as in any project. It is refused if TypeScript finds the name in a component with Blood. TypeScript doesn't know that a field in one of its types and one in a Blood struct are the same, so change the struct by hand.

## What it leaves out

The official extension has these and `runes lsp` doesn't:

- **Sass and Less.** Their names are not known. Properties and colours in them are.
- **Some quick fixes and refactorings.** TypeScript 7 can't write a missing function yet, and `runes lsp` offers no refactorings.
- **Code lenses, and the calls and types above and below.**
- **Your preprocessors**, as [in `runes check`](type-checking.md#what-it-leaves-out).

It also needs a `tsconfig.json` or `jsconfig.json`. Without one you only get what the compiler says.

## Only open projects that you trust

The server runs the TypeScript that is in the project's `node_modules`, and content mappers that its `tsconfig.json` names. In VS Code the extension stays off until you trust the folder.

## How it works

TypeScript 7 has a language server of its own, and it can read other kinds of files through a program that turns them into TypeScript. `runes lsp` starts that server with itself as this program, passes on what you type, and puts the answers into the terms of your component. To that it adds what the compiler finds.

Every pull request edits components without saving them, and [compares the problems with a new `runes check`](https://github.com/aewing/blood-runes/blob/master/tests/lsp.mjs) on the same text. It also asks the official server and this one [about every word of a small app](https://github.com/aewing/blood-runes/blob/master/tests/lsp-official.mjs), and [each difference is on record](https://github.com/aewing/blood-runes/blob/master/tests/lsp/differences.txt).
