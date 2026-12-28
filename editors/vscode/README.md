# Blood Runes for Svelte

Type errors, compiler warnings, quick fixes, completions, explanations, colours, definitions, references, renames and an outline in Svelte components, also in those with `<script lang="blood">`.

It runs [`runes lsp`](https://runes.vibes.dev/docs/editors/), and that needs a TypeScript which is a native program. Add both to your project:

```bash
npm install --save-dev "@blood-runes/cli" tsrs
```

Without `runes` in the project, the extension takes the one on your `PATH`, or the one that `runes.path` names.

Disable the extension "Svelte for VS Code" in the workspaces where you use this one, because both would show the same problems. [What it leaves out](https://runes.vibes.dev/docs/editors/#what-it-leaves-out) helps you to choose.

## Settings

| Setting | What it does |
|---|---|
| `runes.path` | Where the `runes` program is, if it isn't in the project or on the `PATH` |
| `runes.typescript` | Which TypeScript to use, if there are several |
| `runes.blood` | Which Blood to use for Blood code, if it isn't on the `PATH` or in `~/.blood` |
| `runes.compilerWarnings` | Warnings to leave out or to show as errors, such as `{ "css_unused_selector": "ignore" }` |
