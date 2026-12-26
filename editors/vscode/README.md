# Blood Runes for Svelte

Type errors, compiler warnings, quick fixes, completions, explanations, colours, definitions, references, renames and an outline in Svelte components, also in those with `<script lang="blood">`.

It runs [`runes lsp`](https://runes.vibes.dev/docs/editors/), which you have to [install](https://runes.vibes.dev/docs/command/#install-it), for example with `npm install --global @blood-runes/cli`. If `runes` isn't on your `PATH`, set `runes.path`. Your project also needs a TypeScript 7.1 that is a native program:

```bash
npm install --save-dev tsrs
```

Disable the extension "Svelte for VS Code" in the workspaces where you use this one, because both would show the same problems. [What it leaves out](https://runes.vibes.dev/docs/editors/#what-it-leaves-out) helps you to choose.

## Settings

| Setting | What it does |
|---|---|
| `runes.path` | Where the `runes` program is |
| `runes.typescript` | Which TypeScript to use, if there are several |
| `runes.blood` | Which Blood to use for Blood code, if it isn't on the `PATH` or in `~/.blood` |
| `runes.compilerWarnings` | Warnings to leave out or to show as errors, such as `{ "css_unused_selector": "ignore" }` |
