# Linting

`runes lint` finds in components what [`eslint-plugin-svelte`](https://sveltejs.github.io/eslint-plugin-svelte/) finds, with the same rules and messages. [The differences](#differences-from-eslint) are on record. It also has the recommended rules of [ESLint](https://eslint.org) and [typescript-eslint](https://typescript-eslint.io), and rules that need the types in components. It is **experimental**: options can change.

```bash
npx runes lint src
npx runes lint src --fix
```

Without a config, the recommended rules of `eslint-plugin-svelte` apply. It looks at `*.svelte`, `*.svelte.js` and `*.svelte.ts`. Lint your other files with oxlint or ESLint.

It ends with 0 if there are no errors, with 1 if there are errors or more warnings than `--max-warnings` allows, and with 2 if the arguments or the config are wrong. `runes lint --help` lists all options.

[In editors](editors.md), `runes lsp` shows the same problems while you type.

## Move from ESLint

```bash
npx runes lint --init src
```

This asks the ESLint in your project which rules apply to each file, and writes a `runes-lint.json` with those that exist here. It names each rule of yours that doesn't exist here, by plugin. In Immich that takes two seconds and takes over 127 rules.

[What is missing](#what-is-missing) says what to do about those. Without ESLint in the project, `--init` writes a config with the recommended rules. It never overwrites one.

## Configure it

Put a `runes-lint.json` into the folder of your project. Each file has the one that is nearest to it, in its folder or above, and only that one. Rules have the names and options they have in ESLint:

```json
{
  "extends": ["eslint:recommended", "typescript-eslint:recommended", "recommended"],
  "ignores": ["src/generated"],
  "rules": {
    "no-empty": "off",
    "@typescript-eslint/no-explicit-any": "warn",
    "svelte/no-reactive-reassign": ["error", { "props": false }]
  },
  "overrides": [{ "files": ["src/routes/**"], "rules": { "svelte/no-at-html-tags": "error" } }]
}
```

| Key | What it takes |
|---|---|
| `extends` | `"recommended"` for the rules of `eslint-plugin-svelte`, `"eslint:recommended"`, `"typescript-eslint:recommended"`, or a list of them. The order doesn't matter |
| `rules` | `"off"`, `"warn"` or `"error"`, or a list with that and the options |
| `overrides` | A list with `files`, maybe `ignores`, and the `rules` and `globals` for them |
| `ignores` | Files and folders to leave out |
| `env` | Whose globals exist: `["browser", "node"]`, which is also what applies without it |
| `globals` | More of them, such as `{ "gtag": "readonly" }`. Also `"writable"` and `"off"` |
| `settings` | What the rules for Svelte read from ESLint's `settings.svelte` |
| `noInlineConfig` | `true` if comments in scripts may not change what the rules do |
| `reportUnusedDisableDirectives` | What an `eslint-disable` without a use is, `"warn"` if you don't say |

It names the rules in your config that it doesn't have, so you know what nothing checks. A key, an option or a value that it doesn't know is an error, except in `settings`, where ESLint allows any. The comments of ESLint work: `eslint-disable` and its relatives in scripts and in HTML comments, and `/* eslint no-empty: "off" */` and `/* global gtag */` in scripts.

## Rules that need types

These look at the types in components, which ESLint can only do slowly and other native linters can't do at all:

```json
{
  "extends": "recommended",
  "rules": {
    "@typescript-eslint/no-floating-promises": "error",
    "@typescript-eslint/no-misused-promises": "error",
    "@typescript-eslint/await-thenable": "error",
    "@typescript-eslint/no-unnecessary-condition": "warn"
  }
}
```

They need a program that knows TypeScript, next to `runes`:

```bash
npm install --save-dev oxlint-tsgolint
```

[`tsrs`](https://github.com/oxc-project/tsrs), which `runes check` uses, works too if `oxlint-tsgolint` isn't there. It is three times as fast, but `no-unnecessary-condition` finds less with it: it accepts `record[key]?.name` where typescript-eslint doesn't.

Three rules of `eslint-plugin-svelte` ask about types too. `svelte/require-event-prefix` always needs the program. `svelte/require-store-reactive-access` and `svelte/no-navigation-without-resolve` do without, and find more in `<script lang="ts">` once one of the rules above is on: a store that comes in as a prop, or a path of the type `ResolvedPathname`. That adds about half to the time.

Seconds for these four rules on all components, on a virtual machine with 4 threads of an Intel Xeon at 2.6 GHz, December 2026:

| Project | Components and modules | With `tsrs` | With `oxlint-tsgolint` |
|---|---:|---:|---:|
| Immich | 460 | 0.4 | 1.2 |
| Windmill | 2,403 | 1.9 | 5.8 |

With SvelteKit, run `svelte-kit sync` first, as for `runes check`.

## What is missing

| Not here | Use |
|---|---|
| `svelte/indent` | A formatter, such as Prettier with `prettier-plugin-svelte` |
| Rules of ESLint and typescript-eslint that their recommended sets don't have, such as `no-console` and `eqeqeq` | ESLint, for these rules alone |
| Rules of typescript-eslint that need types, except the four above | ESLint, for these rules alone |
| Rules of other plugins, such as `unicorn` and `import`, and your own | ESLint, for these rules alone |
| `.js` and `.ts` files that aren't Svelte modules | ESLint or [oxlint](https://oxc.rs) |
| Rules with types in the editor | `runes lint` on the command line |

ESLint can run next to `runes lint`. Turn off there what `runes lint` checks, so that you don't see it twice. Your `eslint-disable` comments work for both.

## How fast it is

Seconds for all components and modules, with the recommended rules of ESLint, typescript-eslint and `eslint-plugin-svelte`, on a virtual machine with 4 threads of an Intel Xeon at 2.6 GHz, December 2026:

| Project | Files | ESLint, 4 processes | `runes lint`, 4 threads |
|---|---:|---:|---:|
| Immich | 460 | 10 | 0.10 |
| Windmill | 2,403 | 45 | 0.83 |

ESLint has four processes here, each with a quarter of the files. In an editor, linting a component with 755 lines takes 3 ms after a key.

## Differences from ESLint

- **Components have types.** ESLint knows nothing about what a `.svelte` file exports, so it says nothing about `dialog.open()` if that returns a promise that nobody waits for. We report it. We also look at conditions in the template, such as `{#if save()}`.
- **Props from other files.** `svelte/require-event-prefix` looks at props whose type is declared in the component.
- **A newer check is missing.** typescript-eslint also reports `a ?? undefined` as unnecessary. The programs with the types don't have that yet.
- **Snippets.** `svelte/prefer-svelte-reactivity` also finds a `Map` or `Date` that is changed inside a `{#snippet}`, where ESLint loses track of variables. It also finds a second one that is assigned to the same variable.
- **`svelte-ignore` around a snippet.** Svelte applies such a comment to what is in the snippet, and so do we. ESLint calls it unused if there is another one inside.
- **Unused props.** `svelte/no-unused-props` works without a program for types, because it reads the types that are written in the component. So its option `checkImportedTypes` has no effect, and types that TypeScript has to work out, such as mapped and conditional ones, count as used.
- **Sass, Less and Stylus.** A `svelte-ignore` comment about unused selectors in front of such a style is never called unused, because that takes compiling the style.
- **`{ #if }` with a space.** Svelte refuses this in runes mode, so `svelte/mustache-spacing` doesn't ask for it there, whatever `tags.openingBrace` says.
- **Properties of stores.** ESLint's `svelte/prefer-destructured-store-props` says nothing about `$user.email` if there is a variable `email` in the block, and reports `$store[id]` with an `id` from a loop, which can't be destructured. We do it the other way round. In runes mode we suggest `const { email } = $derived($user)`, because `$:` doesn't compile there.
- **Length of modules.** `svelte/max-lines-per-block` only looks at components. ESLint takes a whole `*.svelte.ts` for a template.
- **Animations and empty classes.** `svelte/consistent-selector-style` doesn't take the `from` and `50%` of `@keyframes`, or what is in `:nth-child()` and `::part()`, for elements. `svelte/no-unused-class-name` doesn't report a class without a name, which ESLint finds in `class="{a} {b}"`.
- **What the compiler says.** `svelte/valid-compile` compiles the component as it is. It says nothing about components with an `enum` and the like, because they need a preprocessor first. `warningFilter` of your Svelte config counts if it only compares codes, and `onwarn` doesn't.
- **Safer repairs.** `svelte/prefer-style-directive` keeps the parentheses of a condition, and leaves a property alone that is there twice or has `!important` in an expression. `svelte/html-self-closing` doesn't take `<Cell>&nbsp;</Cell>` for empty. `svelte/html-closing-bracket-new-line` doesn't delete a comment before the bracket.
- **Imports and stores.** ESLint takes `export type { Props }` in a component for an assignment to an import, and a store that only has `$count++` for an unused variable. We don't.
- **Repairs are checked.** `--fix` compiles what comes of a repair, and leaves out one that causes an error. ESLint writes it: `svelte/prefer-class-directive` can add a second `class:on`, and `svelte/no-at-const-tags` makes `$derived(a, b)` of `{@const x = (a, b)}`.
- **Repairs that change what the code does.** `svelte/require-store-reactive-access` turns `$a === b` into `$a === $b`, which is what it asks for, but not what the code did. It is a quick fix in the editor, and never part of `--fix`. `svelte/no-useless-mustaches` leaves `{"&amp;"}` alone, because without the braces it is another text. `svelte/html-quotes` puts no quotes around a `class` that can be a list.
- **Writes through types.** ESLint overlooks `(a satisfies T) = 1` and `bind:this={el as HTMLElement}`, and takes `a` for a constant and `el` for a variable without a value. We don't.
- **Globals that are off.** In components, ESLint knows the names of JavaScript itself even if `globals` turns them off.
- **Names in the template.** `no-unused-vars` reports the name in `{#each items as item}`, but doesn't suggest to remove it, because that breaks the block.
- **Comments without a use.** We only call an `eslint-disable` unused if it names a rule that is on. A comment for all rules can be for one that only your ESLint has.
- **What Svelte can't read.** ESLint knows syntax such as `using` that Svelte refuses in components. That is an error here.
- **No `svelte/indent`.** Leave the layout to a formatter.
- **Rules for Svelte 3 and 4.** `svelte/require-event-dispatcher-types` and `svelte/experimental-require-strict-events` never report anything in a project with Svelte 5. They are accepted and do nothing.
