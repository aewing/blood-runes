# Working on Blood Runes

Read [DESIGN.md](DESIGN.md) first. The short version: this is a port of `svelte/compiler` 5.63.0 to Blood, and the official compiler decides what is right. Same tree, same messages and positions, same output bytes.

## Setup

`tools/setup.sh DIR` installs Blood 0.0.26 into `~/.blood` and puts a checkout of Svelte 5.63.0 with its dependencies in `DIR`. Then `export PATH="$HOME/.blood/bin:$PATH"`. The comparison scripts take the path of `DIR/packages/svelte` as their first argument, written as `SVELTE` below.

`DIR` must be a new folder or one that this script made: installing replaces its `node_modules`.

Use Node 24 for the comparisons. After some thousands of errors, V8 in Node 22 hides the `message` of those of Svelte when they are copied, and that shows up as a difference.

On Windows, run the scripts in the Bash of [Git for Windows](https://gitforwindows.org). Blood also needs LLVM, and the Visual Studio Build Tools with C++ and a Windows SDK.

Clang has to be version 16 or newer. For WebAssembly, `tools/build-wasm.sh` gets a Clang and a linker of its own into `~/.cache/blood-runes`.

## Commands

```bash
blood check runes.js            # type-check one package
blood test runes.js             # its tests; add -k NAME for one
blood lint                      # before finishing
blood show SYMBOL --sig         # look up a definition, in our code or std
blood map --sig std.text        # signatures of a namespace
blood guide language            # also: std, ownership, effects, packages
node tests/printer.mjs SVELTE DIR...    # our parser and printer against acorn and esrap
node tests/js-parser.mjs SVELTE DIR...  # the JavaScript and TypeScript parser, add --erase to compare without types
node tests/template.mjs SVELTE DIR...   # the template parser, add --outline to skip what is inside scripts
node tests/css-parse.mjs SVELTE         # the CSS parser
node tests/css-output.mjs SVELTE        # scoped CSS, source maps and unused selectors
node tests/css-prune.mjs SVELTE         # which selectors match an element
node tests/values.mjs SVELTE            # constant values of random expressions
node tests/analysis.mjs SVELTE DIR... --phase analysis   # everything the analysis finds out. analysis-legacy lets each component show its mode, as client-legacy and server-legacy do below
node tests/output.mjs SVELTE DIR... --phase client       # one set of options, natively, with a diff of what differs
tools/build-wasm.sh                     # the npm package's compiler, which the next six need
node tests/api.mjs SVELTE DIR... --seed 1       # whole results with random options: the quickest full check, a few seconds
node tests/api.mjs SVELTE DIR... --trees         # what `parse` gives. --modules is for `.svelte.js`, --damage breaks every file first
node tests/preprocess.mjs SVELTE DIR... --random 1000 --seed 1   # `preprocess`, with random preprocessors
node tests/migrate.mjs SVELTE DIR...            # `migrate`, also with --damage
node tests/print.mjs SVELTE DIR... --seed 1     # `print`, over whole trees, parts of them and changed ones
node tests/runtime.mjs SVELTE [OTHER]...        # the runtime has every function that our output calls
node tests/command.mjs SVELTE DIR...            # the `runes` command. Build runes.cli.main into out/runes first
node tests/check.mjs                            # `runes check` against svelte-check. `npm ci --prefix tests/check --ignore-scripts` first. With a PROJECT it compares that one
node tests/watch.mjs                            # `runes check --watch` against a new check after each change
node tests/lsp.mjs                              # `runes lsp` with unsaved text against a new `runes check`
node tests/lsp-official.mjs                     # and its answers against svelte-language-server. `npm ci --prefix tests/lsp --ignore-scripts` first. Known differences are in tests/lsp/differences.txt, and `--update` writes them again
node tests/lsp-session.mjs                      # configs that change, scripts, missing packages
node tests/lint.mjs                             # `runes lint` against ESLint, with the test cases of eslint-plugin-svelte. `npm ci --prefix tests/lint --ignore-scripts` first
node tests/lint-core.mjs                        # with those of ESLint and typescript-eslint. `--rule NAME` runs one
node tests/lint-unused.mjs                      # and comments such as `eslint-disable` without a use
node tests/lint-init.mjs                        # `runes lint --init`, which takes over a config of ESLint
node tests/lint-command.mjs                     # files that it changes, and configs with mistakes
node tests/lint-repairs.mjs [SEED]              # what it repairs still compiles. The two above that download tests have to run first
node tests/lint-types.mjs                       # its rules that need types
node tests/lint-projects.mjs PROJECT...         # the same comparison for all components of a project. `--config tests/lint/all.json` has the recommended rules of all three
node tools/lint-names.mjs                       # generate the names that its rules know again, and `tools/lint-options.mjs` the options that they take
node tests/typing.mjs DIR... [--every N]        # every text that is there while someone types these components, converted and compiled. Nothing may stop
node tests/lsp-neovim.mjs [NVIM]                # the setup for Neovim from docs/editors.md
(cd editors/vscode && npm ci --ignore-scripts && node node_modules/esbuild/install.js && npm test)  # the extension in VS Code. Without a screen, put `xvfb-run -a` in front of `npm test`
node tests/format.mjs FOLDER [PART...] [--safe] # `runes format` against Prettier: its fixtures, two projects and the libraries. `npm ci --prefix tests/format --ignore-scripts` first, and build runes.pretty_phase.main into out/pretty_phase. --safe compiles components before and after, and compares comments and words. --comments SEED puts a comment into each file, and --damage SEED changes something
node tests/format-settings.mjs RUNES            # the config files that `runes format` reads, against Prettier
node bench/editor.mjs PROJECT                   # how long `runes lsp` and svelte-language-server take
node tests/cli-package.mjs FOLDER               # the npm packages of the command, installed from files that `tools/cli-packages.mjs FOLDER` packs
node tests/incremental.mjs                      # `runes check --incremental` against a new check, after changes and with a damaged cache. With a PROJECT it makes random changes to that one
node tests/tsx.mjs tests/check DIR...           # components as TypeScript, against svelte2tsx
node tests/libraries.mjs out/libraries          # downloads the components of 59 published libraries, to compare with the lines above
node tests/libraries.mjs out/npm --all && node tests/api.mjs SVELTE @out/npm/components.txt --builds   # thousands of npm packages. Takes about 10 minutes and 4 GB, so not on GitHub
node tests/app.mjs                      # a whole SvelteKit app with each compiler. `npm ci --prefix tests/app --ignore-scripts` first
(cd tests/blood && npm ci && npm test)  # components with Blood in a browser. `node bench.js` measures them
node tests/blood-names.mjs [WORD]       # another name for every name in components with Blood. Blood says whether all of it still fits
node tests/rename-random.mjs --seed 1 --rounds 10  # renames in random projects, whose components use each other in random ways. The test knows what each name stands for, so it sees a use that is missed. With `--render`, it also compares the pages before and after, for which it needs `tools/build-wasm.sh`, `npm ci --prefix tests/blood` and Clang 21. With `--programs`, it builds the Blood code before and after each rename, and both have to be the same program (tests/same-program.mjs). `--odd` only does this for components in which one word means many things. With `--keep`, a project with a mistake stays in tests/check/.random-N
(cd site && npm ci && node --no-concurrent-sparkplug --test --test-force-exit dev.test.js)  # the same with SvelteKit's development server
node tests/blood-damage.mjs --seed 1    # broken components with Blood
node tools/methods.mjs                  # after an upgrade of Blood: which of its methods change something
node --test npm/test/*.test.js          # the npm package, and tests/types.sh its type definitions
node tests/suites/run.mjs CHECKOUT      # Svelte's own tests with our compiler. CHECKOUT is the root of its repository
node tests/a11y-inputs.mjs SVELTE OUT   # random components for the accessibility warnings, to compare with the line above
node bench/run.mjs                      # the benchmarks, see docs/benchmarks.md
node bench/build.mjs                    # the same for a whole Vite build
node bench/others/run.mjs               # and next to the ports in Rust. `npm ci --prefix bench/others --ignore-scripts` first
node tools/shims.mjs tests/check        # type definitions of svelte2tsx, and `node tools/since.mjs FOLDER` which version brought each warning
node tools/names.mjs SVELTE             # generate the lists of names again, and tools/aria.mjs the ARIA tables
node tools/widths.mjs                   # how wide Prettier thinks each character is
node tools/web-names.mjs                # the names and texts of HTML and CSS for `runes lsp`, and tools/bridge.mjs its copy of pkg/bridge
```

`--no-concurrent-sparkplug` is there because Node 24 can hang when it exits while V8 compiles JavaScript in the background, which `--test-force-exit` makes likely: 6 of 42 runs of `docs.test.js` never ended, and 0 of 45 with it.

`tests/phase.mjs` runs one compiler phase over many files. It goes through a targeted `blood test`, which needs little memory. Set `RUNES_BUILT=1` to use the build of `pkg/phases` in `out/phases` instead. A new phase needs one `match` arm in `pkg/phases/src/main.blood` and one comparison script in `tests/`.

## Look before writing

Blood and its standard library already have much of what a compiler needs. Two checks are part of the work:

- **Before a new module**, read `blood guide std`, list the modules with `blood map --sig std`, and search them for what the module needs. Write a helper by hand only when nothing there fits, and say why in its comment.
- **At every milestone**, go back over what was written and ask whether Blood has a better way: a library function, a language feature, or a better shape for the data.

Already found, and easy to miss:

| Need | Use |
|---|---|
| Write JSON | `std.json.Writer`, or `@derive(std.Json)` when the shape matches |
| Search bytes | `std.bytes.find`, `find_byte`, `find_byte2`, `find_byte3`, and `ByteSet.find_first` |
| ASCII classes and case | `std.text.is_ascii_alpha`, `is_ascii_alnum`, `std.bytes.eq_ignore_ascii_case` |
| Append a code point | `Vec.push_scalar` |
| Search sorted data | `std.slice.partition_point`, `binary_search_by` |
| Sets of node ids | `std.BitSet`, `std.IdSet`, and `std.Worklist` for walks |
| Encode numbers, hashes | `std.enc`, `std.hash`, `std.crypto` |

`std.text.is_whitespace` is not JavaScript's white space: it has U+0085 and lacks U+FEFF. `std.text.is_ascii_space` lacks the vertical tab. Use `runes.js.white_space_at` and its neighbours.

Lines are counted in two ways. Svelte only counts `\n`, and acorn also counts a lone `\r`, U+2028 and U+2029. `Tree.positions()` gives both.

## How the code is written

- **Port the behaviour, not the objects.** Trees are flat `Vec`s of small `Copy` nodes with `u32` ids, and id `0` (`NONE`) means "nothing". Never change a source tree after parsing. Facts about nodes go in tables.
- **Keep Svelte's structure visible.** One Blood file per Svelte file or small group, with the same function names where that reads well, so a change upstream is easy to find here.
- **Every gap is explicit.** Something not ported yet must fail with an error that names it. It must never produce wrong output quietly, and never fall back to Svelte's compiler, which only the tests may import.
- **Text is UTF-8 bytes.** Positions are byte offsets. They become UTF-16 only on output, so watch every place where Svelte measures a string's `length`.
- **Comments** say what the code can't. No names of people, no dates, no history.
- Two-space indentation, `priv` for everything another package doesn't need, tests next to the code in `*_tests.blood`.

## How the docs are written

`docs/` is the documentation on GitHub and on the site. `site/src/lib/pages.js` has the menu and the descriptions for search results. For a look at a change, run `npm ci && npm run dev` in `site`, and `npm test` after `npm run build`.

- **Say the most useful thing first**, on a page and in a paragraph. Then the reasons.
- **Write as you would explain it to a colleague**, who knows Svelte but not compilers or Blood. Prefer "you" and active verbs, and join short sentences that belong together.
- **Give numbers with their conditions**, and only those that a script in this repository can repeat.
- **Say what doesn't work** as plainly as what does.
- **Keep headings short and stable.** The site links to them, and so do error messages.
- Name no version of Svelte except the current one. `tools/svelte-version.mjs` checks that.

## Blood, for people new to it

- No imports. Write the full path, such as `runes.js.Tree`. A package that uses another lists it in `deps` in `package.blood`, by name and without a path: Blood refuses paths in a package that is installed from GitHub.
- Parameters borrow. `mut` and `move` are repeated at the call: `advance(mut p)`. `let` is always mutable.
- `x.to_u64()`, not a cast. `.len()` is a call. Indexing takes `u64`.
- `if x is .Some(v)`, `let .Some(v) = x else { return }`, `match` must cover every case.
- `Vec.get` and `Map.get` copy the value. Use `v[i]` or `get_view` to look without copying.
- `fn f() -> T fails { E }`, `fail`, `?`, `??`, `try { } catch { E { .. } => v }`.
- Closures can't be stored or returned, and a closure parameter can't name its own failures. Use an `enum` and a `match` instead.
- In strings `$x` and `${e}` insert values, and `$$` is a dollar sign.
- `'x'` is a byte. Compare a byte slice to text with `slice.eq("text")`.
- `b"…"` has no such escape: write one `$` there.
- `namespace` and `test` are keywords. `catch` names the fields of the error.
- A trailing closure in a condition goes inside the parentheses of the call: `if list.any({ x => x > 0 }) {`.
- A recursive function can't be called from inside a closure. `blood check` lets it pass and the build does not, so use a loop.
- `blood check PACKAGE` can miss errors in functions that nothing reaches yet. `--all-errors` shows them.
- `push_byte` on a `str` takes ASCII only.
- `///` must sit directly on a definition. Use `//` for a note at the top of a file.
- A function whose last line is a call returns that call's value. Write `let _ = f()` to drop it.

## Checks on GitHub

Every pull request, and every push to `master`, runs the type checks, the tests and the full comparisons in [check.yml](.github/workflows/check.yml). Use it for the heavy runs, and keep to small targeted ones locally.

## Memory

A build of everything can need a few gigabytes. Prefer `blood check` and targeted `blood test`. Don't run two builds at once.

## The extension for VS Code

`editors/vscode` starts `runes lsp` and colours components. Its grammars are generated: change `make-grammar.mjs` and run it. `npm run package` makes a file to install, with the version of the npm package.

Each release has that file as `blood-runes-vscode.vsix`. Nothing publishes it in a marketplace. That needs a publisher in the [Visual Studio Marketplace](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) whose name goes into `package.json`, a token for it, an icon, and `private` taken out. Then `npx vsce publish --packagePath FILE` uploads the file. [Open VSX](https://github.com/eclipse/openvsx/wiki/Publishing-Extensions), for editors such as VSCodium and Cursor, has accounts and tokens of its own and takes the same file with `npx ovsx publish FILE`.

## The site

`site` is a SvelteKit app that shows the pages in `docs`, and our own compiler compiles it. Build `npm/dist/runes.wasm` first, then `npm ci`, `npm run dev`, `npm run build` and `npm test` in that folder. A new page needs a file in `docs` and a line in `site/src/lib/pages.js`. `npm run images` draws the picture for shared links again.

The playground's editor is Monaco, with [`monaco-blood`](https://github.com/aewing/monaco-blood) for `<script lang="blood">`, which it colours. It can't run those, because `blood build` needs Clang and a linker to make WebAssembly.

`docs/blood-components.md` has examples that run: a line that is only a link to a file in `docs/examples` becomes the component with its source. So `npm run build` needs Blood on the PATH, and Clang. The tokenizer for Svelte is in `site/src/lib/svelte-language.js`.

## Following a new Svelte release

[`follow.yml`](.github/workflows/follow.yml) looks for new stable versions of Svelte 5 every day. Each one gets an issue that says whether our output is still the same, which files of Svelte's compiler changed, and what differs. A version whose issue is closed doesn't get another. To compare with any version without an issue, start the workflow by hand and name it. GitHub stops the schedule of a repository after 60 days without activity, and says so by email.

To port version `X`, in a clean checkout:

1. `tools/setup.sh DIR X`, then `node tools/follow.mjs report DIR`. That changes the version everywhere, builds, compares, and writes the same report to `out/follow.md`.
2. Read what changed: `git -C DIR diff svelte@OLD HEAD -- packages/svelte/src/compiler`. Port every change in behaviour to the Blood file of the same name, also those that no test reaches. Look at the dependencies in the report too: `esrap` and `acorn` decide part of the output.
3. Generate the lists again with `names.mjs`, `diagnostics.mjs` and `aria.mjs` in `tools`.
4. Go on until all checks on GitHub pass, with the new version's own tests. Then run the benchmark again and [release](#releasing).

The version comes from `peerDependencies` in `npm/package.json`. `node tools/svelte-version.mjs X` changes it and every copy, and without `X` it fails when one differs. CI runs that.

The peer range stays one exact version, even when the output didn't change, because a release is as quick as a wider range. [DESIGN.md](DESIGN.md#which-runtimes-work) has the reasons.

## Releasing

Run `node tools/version.mjs X`, which changes every place that names the version, and give "Unreleased" in `CHANGELOG.md` that version as its heading. Without `X` it fails when a place differs, and CI runs that. Once the version is on `master`, [`release.yml`](.github/workflows/release.yml) builds and tests the npm packages and the `runes` command for every platform, makes a GitHub release with them, and publishes the packages on npm. It does nothing when the version has a release already.

A release that stopped before npm had every package finishes on its own: the workflow looks once an hour, and publishes what is missing from the files of the GitHub release.

Merge nothing that changes `.github/workflows` while a release runs. GitHub refuses a release of a commit whose workflows are not those of `master`, and the release fails before anything is published. Then run the workflow again on `master`.

The builds are in [`build.yml`](.github/workflows/build.yml), which also runs for every pull request. Only the last two jobs of the release may write, and they run nothing from the repository.

### Checking a release

The module in the npm package can be built again on any machine that Blood supports. These two have to print the same:

```bash
git checkout vVERSION && tools/build-wasm.sh && shasum -a 256 npm/dist/runes.wasm
npm pack blood-runes@VERSION && tar -xOf blood-runes-VERSION.tgz package/dist/runes.wasm | shasum -a 256
```

This works for versions after 0.1.0, which was built before Clang was pinned.

`gh attestation verify FILE --repo aewing/blood-runes` tells whether a file of the GitHub release was made by the workflow, and from which commit. `npm audit signatures` does it for the npm package in a project.

### npm

There are seven packages: `blood-runes`, `@blood-runes/cli` with the `runes` command, and one for each platform with the program, such as `@blood-runes/cli-linux-x64`. All have the version of `npm/package.json`. `tools/cli-packages.mjs` packs those of the command.

npm accepts the workflow without a token, as a trusted publisher, but only for packages that exist. A new name needs these steps by hand, shortly before the first release that uses it, because npm drops the setting if nothing is published with it soon. The scope `@blood-runes` has to exist as an [organization](https://www.npmjs.com/org/create) first.

Name the exact version of npm. `npx npm@11` runs any npm 11 that is installed, and older ones don't know `trust`. `npm trust list` shows whether it worked.

```bash
npx npm@11.21.3 login
node tools/cli-packages.mjs out/names --placeholders   # empty packages with version 0.0.0
for name in cli-linux-x64 cli-linux-arm64 cli-darwin-arm64 cli-darwin-x64 cli-win32-x64 cli; do
  npm publish out/names/blood-runes-$name-0.0.0.tgz
  npx npm@11.21.3 trust github "@blood-runes/$name" --file release.yml --repo aewing/blood-runes --allow-publish
done
```

The same in PowerShell, for a single name:

```powershell
npx npm@11.21.3 login
node tools/cli-packages.mjs out/names --placeholders
npm publish out/names/blood-runes-cli-win32-x64-0.0.0.tgz
npx npm@11.21.3 trust github "@blood-runes/cli-win32-x64" --file release.yml --repo aewing/blood-runes --allow-publish
```

A new platform needs a line in `tools/cli-packages.mjs` and one in `build.yml`. As long as npm doesn't have its name, releases leave it out of `@blood-runes/cli` and say so in a warning, because Yarn 1 can't install a package that names a missing one. The archive for GitHub is there anyway.
