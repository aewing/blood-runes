# @blood-runes/cli

Checks [Svelte 5](https://svelte.dev) projects as `svelte-check` does: types in scripts and templates, errors and warnings of the compiler, and unused styles. It is a native program. An app with 2,239 components takes it under 4 seconds, and `svelte-check` almost three minutes.

```bash
npm install --save-dev "@blood-runes/cli" tsrs
npx runes check
```

There is nothing to configure. `tsrs` is a port of TypeScript 7 to Rust, and can stay next to the TypeScript that you have. If yours is 7.1 or newer, you don't need it.

It works with any version of Svelte 5, on Linux with glibc 2.28 or newer or with musl, such as Alpine (x64 and arm64), on Windows (x64) and on macOS 15 or newer (Apple silicon and Intel).

- [Type checking](https://runes.vibes.dev/docs/type-checking/): options, speed, and what it leaves out
- [Editors](https://runes.vibes.dev/docs/editors/): `runes lsp`, a language server for VS Code, Neovim and others
- [The `runes` command](https://runes.vibes.dev/docs/command/), which also compiles whole folders of components

## Licence

MIT. This is a port of Svelte's compiler, so the notices in `THIRD_PARTY_NOTICES.md` apply too. It is not an official Svelte or Blood project.
