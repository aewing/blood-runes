# What differs from Svelte's compiler

The results are the same as those of Svelte 5.63.0, byte for byte. That goes for both modes of Svelte 5: **runes mode**, for components with `$state`, `$props` and the other runes, and **legacy mode**, for the syntax of Svelte 4 with `export let` and `$:`. As with Svelte, each component shows by itself which one it has, and the option `runes` can decide it for all.

This page lists the exceptions.

## Where Svelte has a bug

- **Casts like `(x: T)`** outside of parameters are an error here, as in TypeScript. Svelte drops the type or crashes.
- **Comments stay in place** in files with a line break other than `\n` or `\r\n`, such as a lone `\r`. Svelte drops them or moves them into other code.
- **Where Svelte's compiler crashes**, or writes code that isn't valid JavaScript, ours may give something else. Broken files can cause that. The checks count these cases, and don't compare them any further.

## Scripts in Blood

`<script lang="blood">` makes [a Blood component](blood-components.md), which is experimental. Svelte reads such a script as JavaScript.

## Small things

- **Very deep nesting** is an `InternalError` that says so. Svelte runs out of stack at about the same depth: some hundreds of elements inside each other.
- **Trees have no keys without a value.** Where Svelte's `parse` gives `index: undefined`, the key is missing here. As JSON, the trees are the same.
- **`ast` in the result of `compile`** is made when it is first read.
- **`ast` has no types.** With `lang="ts"`, Svelte takes them out of this tree as well, but leaves some in the `extend` function of `<svelte:options customElement>`.
- **Half of an emoji**, which only broken text has, is shown as `�` in messages.

If you find another difference, [please report it](https://github.com/aewing/blood-runes/issues). A component and the options are all it takes.

## Up to version 0.1.0

The first version had no legacy mode. It compiled every component as if the option `runes` were `true`, so `export let` and `$:` were errors. Set `runes: true` if you want to keep that.
