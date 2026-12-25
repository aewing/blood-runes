# Editors

`runes lsp` is a language server: it shows type errors, and errors and warnings of the compiler, as you type. It follows the same rules as [`runes check`](type-checking.md), so your editor and your CI agree. It also understands [components with Blood](blood-components.md), which other tools report as broken JavaScript.

It is young. [What it leaves out](#what-it-leaves-out) says whether it can replace the official extension for you.

## Set it up

It needs the same as `runes check`: [the `runes` command](command.md#download-it), and a TypeScript that is a native program in your project, such as `tsrs`. You don't have to change your `tsconfig.json`.

An editor starts it with `runes lsp` and talks to it over standard input and output. Use it for `.svelte` files, in place of the official server.

## Options

| Option | What it does |
|---|---|
| `--typescript PACKAGE` | Which TypeScript to use, if there are several |
| `--compiler-warnings LIST` | Warnings to leave out or to treat as errors, such as `css_unused_selector:ignore,a11y_autofocus:error` |
| `--scripts` | Also show problems in `.ts` and `.js` files, for editors without another TypeScript server |

## What it leaves out

- **Everything except problems.** There is no hover, completion or renaming yet.
- **The CSS checks of editors**, such as unknown properties.
- **Your preprocessors**, as [in `runes check`](type-checking.md#what-it-leaves-out).
- **Types inside of Blood code.** Those are checked when it is built.
- **Projects without a `tsconfig.json` or `jsconfig.json`.** You only get what the compiler says.

## Only open projects that you trust

The server runs the TypeScript that is in the project's `node_modules`, and content mappers that its `tsconfig.json` names.

## How it works

TypeScript 7 has a language server of its own, and it can read other kinds of files through a program that turns them into TypeScript. `runes lsp` starts that server with itself as this program, passes on what you type, and adds what the compiler finds.

[Every pull request](https://github.com/aewing/blood-runes/blob/master/tests/lsp.mjs) edits components without saving them, and compares the problems with a new `runes check` on the same text.
