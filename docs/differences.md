# Differences from Svelte

Blood Runes generates the same output as Svelte 5.63.0, byte for byte, with the few exceptions on this page.

That covers both of Svelte 5's modes: **runes mode**, for components that use `$state`, `$props` and the other runes, and **legacy mode**, for the Svelte 4 syntax with `export let` and `$:`. The compiler picks the mode for each component by looking at its code, as Svelte does, unless you set the `runes` option.

## Bugs in Svelte that we don't copy

- **Casts like `(x: T)`** are only valid in parameters. Anywhere else they are an error here, as in TypeScript. Svelte drops the type or crashes.
- **Comments stay where they are** in files with unusual line breaks, such as a lone `\r`. Svelte drops them or moves them into other code.
- **When Svelte's compiler crashes** or generates invalid JavaScript, which broken files can cause, ours may do something else. Our tests count these cases but don't compare them any further.

## Blood components

`<script lang="blood">` makes [a Blood component](blood-components.md), which only we have. Svelte would read that script as JavaScript.

## Details of the API

These only matter if [your own code calls the compiler](api.md):

- **Deep nesting.** After some hundreds of elements inside each other, you get an `InternalError` that says so, and with more than 2,000 a `CompileError` with the code `nested_too_deeply` and the place. Svelte runs out of stack at about the same depth.
- **Missing keys.** Where Svelte's `parse` returns `index: undefined`, our tree leaves out the key. As JSON, the trees are identical.
- **`ast` is created on demand.** `compile` only builds it when you first read it.
- **`ast` never contains types.** With `lang="ts"`, Svelte removes them as well, but leaves some in the `extend` function of `<svelte:options customElement>`.
- **Broken emoji.** If a file contains half of one, messages show it as `�`.

## Version 0.1.0

The first release had no legacy mode. It compiled every component in runes mode, so `export let` and `$:` were errors. To keep that behaviour, set `runes: true`.

## Report a difference

If you find one that isn't listed, [please open an issue](https://github.com/aewing/blood-runes/issues). The component and your compiler options are all we need.
