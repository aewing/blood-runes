# Linting

`runes lint` finds in components what [`eslint-plugin-svelte`](https://sveltejs.github.io/eslint-plugin-svelte/) finds, with the same rules, messages and positions. It is **experimental**: rules are still missing, and options can change.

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

## Differences from ESLint

- **Snippets.** `svelte/prefer-svelte-reactivity` also finds a `Map` or `Date` that is changed inside a `{#snippet}`, where ESLint loses track of variables. It also finds a second one that is assigned to the same variable.
- **`svelte-ignore` around a snippet.** Svelte applies such a comment to what is in the snippet, and so do we. ESLint calls it unused if there is another one inside.
- **Sass, Less and Stylus.** A `svelte-ignore` comment about unused selectors in front of such a style is never called unused, because that takes compiling the style.
- **Rules for Svelte 3 and 4.** `svelte/require-event-dispatcher-types` and `svelte/experimental-require-strict-events` never report anything in a project with Svelte 5. They are accepted and do nothing.
