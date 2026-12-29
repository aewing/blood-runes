# Linting

`runes lint` finds in components what [`eslint-plugin-svelte`](https://sveltejs.github.io/eslint-plugin-svelte/) finds, with the same rules, messages and positions. It is **experimental**: options can change.

```bash
npx runes lint src
npx runes lint src --fix
```

Without a config, the recommended rules apply. It looks at `*.svelte`, `*.svelte.js` and `*.svelte.ts`. Lint your other files with oxlint or ESLint.

## Configure it

Put a `runes-lint.json` into the folder of your project. Rules have the names and options they have in ESLint:

```json
{
  "extends": "recommended",
  "ignores": ["src/generated"],
  "rules": {
    "svelte/no-at-html-tags": "off",
    "svelte/no-reactive-reassign": ["error", { "props": false }]
  },
  "overrides": [{ "files": ["src/routes/**"], "rules": { "svelte/no-at-html-tags": "error" } }]
}
```

It names the rules in your config that it doesn't have, so you know what nothing checks. `eslint-disable` comments work as in ESLint, in scripts and in HTML comments.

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
- **No `svelte/indent`.** Leave the layout to a formatter.
- **Rules for Svelte 3 and 4.** `svelte/require-event-dispatcher-types` and `svelte/experimental-require-strict-events` never report anything in a project with Svelte 5. They are accepted and do nothing.
