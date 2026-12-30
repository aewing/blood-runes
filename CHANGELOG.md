# Changes

What changed for people who use Blood Runes. Each [release](https://github.com/aewing/blood-runes/releases) lists its pull requests.

## Unreleased

- `runes lsp` renames names in Blood code that stay inside of a component. A name that JavaScript or another file can use is refused.
- `runes lsp` finds references in Blood code.
- `"$price€"` in Blood is the value of `price` and a sign, as in Blood itself. With state, such a component didn't build.

## 0.13.0

- `runes lint` finds problems in components: the rules of `eslint-plugin-svelte`, the recommended ones of ESLint and typescript-eslint, and rules that need types. `runes lint --init` takes over the config of your ESLint, and `runes lsp` shows the problems. It is experimental.
- Components with more than 2,000 elements or blocks inside of each other are an error. They could stop the compiler.

## 0.12.0

- The `runes` command runs on Alpine and other systems with musl.
- `runes lsp` starts Blood without a shell.
- `runes format`, an experimental formatter with the layout of Prettier 3.10.3 and `prettier-plugin-svelte` 4.2.0. [What it does](docs/formatting.md). `runes lsp` formats with it too.
- `runes check --no-tsconfig` finds all errors while another check of the same folder runs, such as one with `--watch`. It could miss some. If TypeScript can't read the list of components, that is a failure and no longer looks like a project without errors.
- An app with a single Blood component works on a server. It failed with "BufferSource argument is empty".

## 0.11.0

- The `runes` command for Macs with Intel.
- Compiling is faster when there are many warnings: 61 ms instead of 230 ms for 5,000 of them.
- More than 1,000 nested brackets in Blood are an error. They could stop the compiler.

## 0.10.0

- An extension for VS Code to download with each release. It finds the command in your project.
- Components are built with Blood 0.0.26.

## 0.9.1

- `runes check` reads a `.svelte.d.ts` file next to a component, and `types` in a tsconfig that are relative paths.

## 0.9.0

- `runes lsp` explains tags, attributes and CSS, colours components, and renames in Blood.
- `runes check` is faster.

## 0.8.0

- `runes check` has `--no-tsconfig` and `--ignore`.
- Components with Blood can be built on Windows.

## 0.7.0

- `runes lsp`, a language server for Svelte.

## 0.6.0

- `runes check --incremental`.
- The `runes` command for Windows.

## 0.5.2

- Each system has a package of its own for the `runes` command.

## 0.5.1

- The `runes` command can be installed with npm, as `@blood-runes/cli`.

## 0.5.0

- Components with Blood share Blood's library, so a page loads it once.

## 0.4.0

- `runes check --watch`.

## 0.3.0

- `runes check`, a type checker for Svelte projects.

## 0.2.1

- Props reach components with Blood faster.
- Fixes for what 3,225 npm packages and whole apps showed.

## 0.2.0

- Legacy mode: components with the syntax of Svelte 4.
- Components with `<script lang="blood">`, as an experiment.
- The `runes` command for Linux and macOS, as a download.

## 0.1.0

The first version: the compiler for components with runes, as an npm package.
