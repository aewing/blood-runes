# Real apps and libraries, with legacy mode

Measured with the compiler of `master-i666xo` at aac4e72, against Svelte 5.63.0. No option `runes` was set, so each component picked its mode. No difference was found in any of this.

CI found one bug elsewhere: errors that `migrate` prints had the whole path of a file in the working folder, where Svelte has the relative one. It is fixed, with a test, in 526aba2 on `claude/real-apps`, and merged here.

## GitButler

Desktop and web, from their repository. Svelte's `compile`, `compileModule` and `preprocess` threw in our turn.

| | Result |
|---|---|
| Desktop build | Works. All 1,019 files are the same |
| Web build | Works. All 1,774 files are the same |
| Desktop unit tests | 535 of 535 pass |

`svelte-lexical`, which needs legacy mode, no longer needs Svelte's compiler.

Still needed:

- Svelte 5.63.0 instead of 5.54.0. That version refuses one component of the app, `PrTemplateSection.svelte`, where a local variable `path` hides the store in `$path`. It has to be renamed, with either compiler.
- `@sveltejs/vite-plugin-svelte` 7.4.0 and so Vite 8. The app has 6.2.4 and Vite 6, where the `compiler` option doesn't exist. A Node hook gave `blood-runes` to everything that imports `svelte/compiler` instead.

Only for the test: a fixed `version.name`, the Node adapter for web, and no pinned Node version, because its download was blocked.

## svelte.dev

| | Result |
|---|---|
| Build with Blood Runes alone, while Svelte's three functions throw | Works, 4,011 files |
| Each call of a build given to both compilers | 263 of 263 the same, 86 of them in legacy mode |

Its 6 old components and `@sveltejs/svelte-json-tree` compile as they are. The files of two builds can't be compared, as they differ with Svelte's compiler alone too.

Still needed: `@sveltejs/vite-plugin-svelte` 7.4.0. The lockfile has 7.3.3, and the app's range `^7.3.1` allows the newer one.

Only for the test: a fixed `version.name`, and made-up lists of contributors and donors, because their download was blocked.

## Published components

191,944 components from 3,225 npm packages, each compiled once: for the client or the server, for development with hot reload or production, with and without `async`.

| | Components |
|---|---:|
| Compile, with the same code, styles, source maps and warnings | 191,802 |
| of those, in legacy mode | 91,062 |
| Don't compile, with the same error | 142 |
| Different | 0 |

Anyone can repeat it. The packages and their versions are in `tests/packages.txt`:

```bash
node tests/libraries.mjs out/npm --all
node tests/api.mjs SVELTE @out/npm/components.txt --builds
```

The packages have 716,259 files. Of those, 681,206 are different components, most of them icons, so the script takes about 25 from each folder with more than 150. An earlier count of 133,000 left out more look-alikes, with a script that was not in the repository. Use this one instead.
