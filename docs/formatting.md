# Formatting

`runes format` gives your components the layout of Prettier 3.10.3 with `prettier-plugin-svelte` 4.2.0, 50 to 100 times as fast. It reads the settings that you already have, and it needs neither Prettier nor Node.

It is **experimental**: try it on a branch, and look at the diff before you commit it. Until it isn't, Prettier is the safe choice, or [oxfmt](https://oxc.rs/docs/guide/usage/formatter), which is as fast and breaks some lines differently.

Version 3 of the plugin lays out some things in another way. If your project has it, `runes format` warns you. Update the plugin first, so that you see what comes from which step.

## Use it

[Install the command](command.md#install-it), and name files or folders:

```bash
npx runes format src            # writes the files that change
npx runes format --check src    # writes nothing, and fails if a file isn't formatted
npx runes format "src/**/*.svelte" "!src/generated"
```

It leaves out what the ignore files name, even if you name such a file yourself. So it works with tools that pass the changed files, such as `lint-staged`.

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

| Code | Meaning |
|---|---|
| 0 | All is well |
| 1 | `--check` found files that aren't formatted |
| 2 | There was an error, such as a script with a mistake. The other files, and the other parts of that one, are formatted all the same |

## How close it is

We compare the bytes with those of Prettier 3.10.3 with `prettier-plugin-svelte` 4.2.0:

| Components | The same |
|---|---:|
| [Immich](https://github.com/immich-app/immich), with its options | 413 of 413 |
| Immich, with other options | 413 of 413 |
| [Windmill](https://github.com/windmill-labs/windmill), with its options | 2,240 of 2,240 |
| Windmill, with a narrower page | 2,240 of 2,240 |
| 59 published libraries, with Prettier's defaults | 4,913 of 4,913 |
| The libraries, with 11 other options | 4,913 of 4,913 |
| The libraries, with 10 more | 4,907 of 4,913 |

In the other 6, Prettier writes `class:size-{a}={size-{a}}`, which isn't JavaScript, and we don't. Immich sorts its imports with a plugin, which is left out here. All of Immich and most of Windmill is formatted already, so the rows with other options say more.

| Checking all components | Prettier | `runes format` |
|---|---:|---:|
| Immich | 6.2 s | 0.06 s |
| Windmill | 40 s | 0.44 s |

These are times on a machine with 4 threads. Prettier uses one of them. With two threads we take 0.09 s and 0.84 s.

## What differs from Prettier

**Comments.** Prettier can lose one, or move it to where it means something else:

- **`{a // why`** with the `}` in the next line keeps that line break, also in `{#if}`, `{#each}`, `{#snippet}` and the other blocks. Prettier puts the `}` into the comment, or the comment into the text of the page.
- **`{a /* why */}`** and comments around `a?.b` stay. Prettier drops some of them.
- **A comment in `@custom-selector`** stays.

**Text that would mean something else:**

- **`title='say "hi"'`** keeps its quotes.
- **`{#each a ? b : (c as D) as e}`** keeps its parentheses. Prettier loses one, and the component is broken.
- **`class:size-{a}`** stays short with `svelteAllowShorthand: false`.
- **`#\31  a`** keeps both spaces. The first one belongs to the escape.
- **`@KEYFRAMES`** and **`:GLOBAL`** stay in capitals, since Svelte only knows them in small letters.
- **`a > > b`** stays as it is. Prettier drops one of the two.

**The rest:**

- **CSS, HTML, GraphQL and Markdown in template strings** stay as they are.
- **Sass and Less** stay as they are.
- **`<script lang="blood">`** and all other Blood in a component stay as they are.
- **`svelteSortOrder: "none"`** keeps every part of a component. The plugin deletes the script of one that has no markup, and a style behind a comment at the end. It also empties a style whose attributes touch, as in `<style a="b"c>`, and we don't.
- **`embeddedLanguageFormatting: "off"`** leaves scripts and styles alone. The plugin fails with it.
- **`insertPragma`** leaves empty lines between the parts of a component. With Prettier they appear when it runs a second time.
- **More than 2,000 tags or blocks inside each other**, or 1,000 brackets in CSS, are an error.

Some components change again when you format them a second time: 1 of the 4,913 with the defaults, and up to 3 in 100 with other options. Prettier changes them in the same way.

## What it does for safety

It reads its own result before it writes a file, and compares it with the source: all tags and attributes, the text on the page, the code, the styles, and each comment. If something isn't there any more or means something else, it writes nothing and names the line. That is a bug, so please [report it](https://github.com/aewing/blood-runes/issues). Files that don't change skip this.

- **A script or style that it can't read** stays as it is, and it tells you which line is wrong.
- **A file is replaced as a whole.** If the computer stops in between, you have the old one or the new one.
- **We also compile** all components above before and after, and compare the code, the comments and the words. We put comments in random places, and change files at random, to find what gets lost.
