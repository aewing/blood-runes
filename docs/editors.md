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
- **Completions** in scripts and expressions with imports, for elements, components, props and attributes, after `bind:`, `class:`, `style:`, `on:`, `use:` and the like, for blocks, and in styles.
- **Hovers, definitions, references and renames** across components and scripts, also for `$store` and for `{name}` in a tag.
- **Explanations** of elements, attributes, selectors, properties and Svelte's own blocks, with a link to MDN or Svelte's docs. A hover over a selector shows its specificity, and one over a variable of CSS its values.
- **Colours** in styles, with the editor's colour picker.
- **Tags** that change together, an outline, and folding.
- In VS Code also Emmet, and the end of a tag when you type its `>`.

## Components with Blood

They need [Blood itself](blood-components.md#what-you-need), as building them does.

- You see type errors in Blood code while you type, next to what the compiler finds. `runes check` leaves these to the build.
- Hovers show the types of props, state, functions and Blood's own library. "Go to definition" leads to what the script defines.
- Completions know the names around, and after a dot the fields and methods of the value.
- References and renames work for everything that a component defines, in its script and its template. A prop changes in parents too, whether they have TypeScript or Blood.
- Parents know the props. They get errors for wrong ones, and "go to definition" leads to the prop in the Blood script.
- The VS Code extension colours the script.

An error needs about 160 ms after a key, and Blood takes 170 MB of memory. Variables inside a function have no hovers, because Blood's language server doesn't tell their types.

### What a rename changes

Inside a component with Blood, everything that it defines can have another name.

Between Blood and other files, a rename goes through only if every use is certain. Otherwise it is refused, and the message names the file and line.

| Name | It changes with a rename | It is refused |
|---|---|---|
| A prop | If all uses of the component are plain tags with written attributes, as in `<Child {size} />`. Imports can go through aliases, an `index.ts` and `import * as` | If the component gets `{...props}` anywhere, or is used as a value: in `mount`, a list, a function call, a story, `<svelte:component>` or a type |
| A prop that Blood passes to a component without it | If that component names its props | If it takes them as a whole, as in `let props = $props()` |
| What a script exports | In all files that TypeScript knows | If something can't be followed |
| A field or variant | If its type stays in the component | If its values go to JavaScript or come from there. There it is only the name of a property, or a text |
| A field in TypeScript or JavaScript | If no type in Blood nearby has one with that name | If one has, and its values can be the same |

These are refused as well:

- `children`, and the props of SvelteKit's `+page.svelte` and `+layout.svelte`, which nobody passes by name
- while a component that has the name can't be read, or while the Blood code has an error
- if Blood or TypeScript needs more than ten seconds

A variant with `@derive(Show)` can be part of a text that you show. That text changes with the rename.

TypeScript finds the uses in other files, so they have to belong to a `tsconfig.json`. In a monorepo, a rename reaches every project in the folders that are open. A name in Blood code takes a quarter of a second, and a field about half of one, because Blood checks the result.

## What it leaves out

The official extension has these and `runes lsp` doesn't:

- **Sass and Less.** Their names are not known. Properties and colours in them are.
- **Formatting.** Use Prettier with `prettier-plugin-svelte`, or [oxfmt](https://oxc.rs/docs/guide/usage/formatter), which is much faster and breaks some lines differently.
- **Some quick fixes and refactorings.** TypeScript 7 can't write a missing function yet, and `runes lsp` offers no refactorings.
- **Code lenses, and the calls and types above and below.**
- **Your preprocessors**, as [in `runes check`](type-checking.md#what-it-leaves-out).

It also needs a `tsconfig.json` or `jsconfig.json`. Without one you only get what the compiler says.

## Only open projects that you trust

The server runs the TypeScript that is in the project's `node_modules`, and content mappers that its `tsconfig.json` names. In VS Code the extension stays off until you trust the folder.

## How it works

TypeScript 7 has a language server of its own, and it can read other kinds of files through a program that turns them into TypeScript. `runes lsp` starts that server with itself as this program, passes on what you type, and puts the answers into the terms of your component. To that it adds what the compiler finds.

Every pull request edits components without saving them, and [compares the problems with a new `runes check`](https://github.com/aewing/blood-runes/blob/master/tests/lsp.mjs) on the same text. It also asks the official server and this one [about every word of a small app](https://github.com/aewing/blood-runes/blob/master/tests/lsp-official.mjs), and [each difference is on record](https://github.com/aewing/blood-runes/blob/master/tests/lsp/differences.txt).
