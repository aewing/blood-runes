# What differs from Svelte's compiler

The goal is the same result, byte for byte, as Svelte 5.63.0 in runes mode. These are the exceptions.

## Always runes mode

Svelte compiles a component that uses no runes in legacy mode. Blood Runes compiles every component as if the option `runes` were `true`:

- `export let` and `$:` are errors, with the messages that Svelte has for them in runes mode.
- `runes: false`, as an option or in `<svelte:options>`, is the error `legacy_mode_unsupported`.
- For a component without runes, the code differs from what Svelte makes unless you set `runes: true` there.

[`migrate`](api.md) rewrites most old components.

## Where Svelte has a bug

- **Casts like `(x: T)`** outside of parameters are an error here, as in TypeScript. Svelte drops the type or crashes.
- **Comments stay in place** in files with a line break other than `\n` or `\r\n`, such as a lone `\r`. Svelte drops them or moves them into other code.

## Small things

- **Very deep nesting** is an `InternalError` that says so. Svelte runs out of stack at about the same depth: some hundreds of elements inside each other.
- **Trees have no keys without a value.** Where Svelte's `parse` gives `index: undefined`, the key is missing here. As JSON, the trees are the same.
- **`ast` in the result of `compile`** is made when it is first read.
- **Half of an emoji**, which only broken text has, is shown as `�` in messages.

If you find another difference, [please report it](https://github.com/aewing/blood-runes/issues). A component and the options are all it takes.
