# What differs from Svelte's compiler

Svelte 5 has two modes. **Runes mode** is for components with `$state`, `$props` and the other runes. **Legacy mode** is for the syntax of Svelte 4, with `export let` and `$:`. Blood Runes has runes mode, and its results there are the same as those of Svelte 5.63.0, byte for byte. This page lists the exceptions.

## Always runes mode

Svelte picks the mode for each component, and one without any runes gets legacy mode. Blood Runes compiles every component as if the option `runes` were `true`:

- `export let` and `$:` are errors, with the messages that Svelte has for them in runes mode.
- `runes: false`, as an option or in `<svelte:options>`, is the error `legacy_mode_unsupported`.
- For a component without runes, the code differs from what Svelte makes unless you set `runes: true` there. It behaves the same unless the component relies on legacy mode, for example on a plain `let` that updates the page.

[`migrate`](api.md) rewrites most old components.

## Where Svelte has a bug

- **Casts like `(x: T)`** outside of parameters are an error here, as in TypeScript. Svelte drops the type or crashes.
- **Comments stay in place** in files with a line break other than `\n` or `\r\n`, such as a lone `\r`. Svelte drops them or moves them into other code.

## Scripts in Blood

`<script lang="blood">` makes [a Blood component](blood-components.md), which is experimental and not in a release yet. Svelte reads such a script as JavaScript.

## Small things

- **Very deep nesting** is an `InternalError` that says so. Svelte runs out of stack at about the same depth: some hundreds of elements inside each other.
- **Trees have no keys without a value.** Where Svelte's `parse` gives `index: undefined`, the key is missing here. As JSON, the trees are the same.
- **`ast` in the result of `compile`** is made when it is first read.
- **Half of an emoji**, which only broken text has, is shown as `�` in messages.

If you find another difference, [please report it](https://github.com/aewing/blood-runes/issues). A component and the options are all it takes.
