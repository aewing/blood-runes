# Formatting

`runes format` gives your components the layout of Prettier with `prettier-plugin-svelte`, about 100 times as fast. It reads the settings that you already have, and it needs neither Prettier nor Node.

It is **experimental**: try it on a branch, and look at the diff before you commit it. Until it isn't, Prettier is the safe choice, or [oxfmt](https://oxc.rs/docs/guide/usage/formatter), which is as fast and breaks some lines differently.

## Use it

[Install the command](command.md#install-it), and name files or folders:

```bash
npx runes format src            # writes the files that change
npx runes format --check src    # writes nothing, and fails if a file isn't formatted
```

`runes lsp` formats [in your editor](editors.md). Others can pass a file through standard input:

```bash
npx runes format --stdin-filepath src/App.svelte < src/App.svelte
```

It only formats `.svelte` files. Keep Prettier for the others.

## Settings

It looks for the same files as Prettier, and the closest one counts:

- **`.prettierrc`** in YAML or JSON, `.prettierrc.json`, `.prettierrc.json5`, `.prettierrc.yaml`, and `prettier` in `package.json`, with `overrides`
- **`.editorconfig`**
- **`.prettierignore`** and `.gitignore` in the folder where you run it
- `<!-- prettier-ignore -->`, `// prettier-ignore` and `/* prettier-ignore */` in components

If it can't follow a setting, it says so and changes nothing:

- **A config that is a program**, such as `prettier.config.js`. Move the options into a `.prettierrc`. TOML isn't read either.
- **A plugin that can change components**, such as `prettier-plugin-tailwindcss` or one that sorts imports. `--ignore-plugin NAME` formats without it.
- `experimentalTernaries`

| Option | What it does |
|---|---|
| `--check` | Write nothing, name the files that aren't formatted, and fail if there are any |
| `--stdin-filepath PATH` | Format standard input as if it were this file |
| `--ignore-plugin NAME` | Format without this plugin of your config. Can be given more than once |
| `-q`, `--quiet` | Only show errors |

It ends with 0 if all is well, with 1 if `--check` found something, and with 2 after an error.

## How close it is

We compare the bytes with those of Prettier 3.10.3 and `prettier-plugin-svelte` 4.2.0:

| Components | The same |
|---|---:|
| [Immich](https://github.com/immich-app/immich), with its options | 413 of 413 |
| Immich, with other options | 413 of 413 |
| [Windmill](https://github.com/windmill-labs/windmill), with its options | 2,240 of 2,240 |
| Windmill, with a narrower page | 2,240 of 2,240 |
| 59 published libraries, with Prettier's defaults | 4,913 of 4,913 |
| The libraries, with two sets of 10 and 11 other options | 4,913 of 4,913 each |

Immich sorts its imports with a plugin, which is left out here. Both projects are formatted already, so the rows with other options say more.

| Checking all components | Prettier | `runes format` |
|---|---:|---:|
| Immich | 6.2 s | 0.05 s |
| Windmill | 40 s | 0.40 s |

These are times on a machine with 4 threads.

## What differs from Prettier

- **CSS, HTML, GraphQL and Markdown in template strings** stay as they are.
- **Sass and Less** stay as they are.
- **`<script lang="blood">`** and all other Blood in a component stay as they are.
- **`{#each a ? b : (c as D) as e}`** keeps its parentheses. Prettier loses one, and the component is broken.
- **`svelteSortOrder: "none"`** keeps every part of a component. The plugin deletes the script of one that has no markup, and a style behind a comment at the end. It also empties a style whose attributes touch, as in `<style a="b"c>`, and we don't.
- **`embeddedLanguageFormatting: "off"`** leaves scripts and styles alone. The plugin fails with it.
- **`insertPragma`** leaves empty lines between the parts of a component. With Prettier they appear when it runs a second time.
- **Selectors such as `a > > b`** stay as they are. Prettier drops one of the two.
- **A comment in `@custom-selector`** stays. Prettier drops it.

A few long texts change again when you format them twice. Prettier changes them in the same way.

## What it does for safety

It reads its own result again before it writes a file, and reports an error if that fails. A script or style that it can't read stays as it is, and it tells you why. For all components above we also compile the code before and after: the results differ only in white space and in how names, numbers and strings are written.
