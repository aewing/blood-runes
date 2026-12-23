# Blood Runes design

Blood Runes is Svelte 5 written in [Blood](https://github.com/anomalyco/blood). It is built in three stages, in this order:

1. **The compiler, one-to-one.** `.svelte` in, the same JavaScript and CSS as the official compiler out. It ships as one WebAssembly module and plugs into existing Vite and SvelteKit apps.
2. **Blood components.** `<script lang="blood">` with runes in an ordinary `.svelte` file, compiled to WebAssembly for the browser and to native windows through Blood's `ui` package.
3. **Template languages.** A per-file option that names the template language, so there can be alternatives to Svelte's own syntax.

The compiler is the core and comes first. It has an exact definition of correct (the official compiler's output), it is useful by itself, and the later stages need its parser and analysis.

Status: the compiler works, and passes Svelte's own tests through the npm wrapper. The Blood snippets below are sketches. [README.md](README.md) has the state of each part.

## What the research found

| Finding | Effect on the design |
|---|---|
| Blood's compiler, standard library and `wasm32-unknown-unknown` target are public. The latest release is 0.0.19, with a Linux arm64 build. | We can start now. |
| Blood is pre-alpha and promises no compatibility before 1.0. | Pin the compiler version and upgrade on purpose. |
| Blood closures can't be stored in a local or a field. Every Svelte effect and derived stores its function. | The signals runtime can't be ported as it is. Stage 2 uses generated functions and ids instead. |
| Blood has one owner per value and no hidden reference counting. | Trees are flat arrays with `u32` ids, never linked objects. |
| `vite-plugin-svelte` has a supported `compiler` option that takes `compile`, `compileModule` and `preprocess`. | No fork of the plugin is needed. |
| [`ichor`](https://github.com/terror/ichor), a CC0 JavaScript engine in Blood, has a lexer, parser, scope analysis and printer (about 260 KB of source). It lists 1,152 known test262 failures, 12 of them language tests. | Start from its syntax package. |
| `ichor` accepts a `typescript` option but its parser never reads it. | TypeScript parsing is ours to write, and it's needed early. |
| Rust ports ([rsvelte](https://github.com/baseballyama/rsvelte), [rusvelte](https://github.com/nihilist-narwhal/rusvelte)) reached matching output by comparing against the official compiler over large sets of real components. | Use the same method. |

### Where compile time goes

Svelte 5.61.1 compiling 400 real components (2.4 MB) for the client, profiled on Node 26:

| Phase | Share |
|---|---:|
| Print JavaScript | 21.0% |
| Analysis and scopes | 20.7% |
| Parse JavaScript and TypeScript | 18.3% |
| Transform | 18.1% |
| Parse template and CSS | 10.4% |
| Garbage collection | 5.7% |
| CSS output, source maps and other | 5.8% |

No phase dominates. A fast parser alone could save at most about 29%, so the whole pipeline has to move to Blood.

In the same sample, all 400 components use TypeScript, 396 use runes and 1 uses legacy syntax.

### What a WebAssembly runtime would cost

A small C module stood in for Blood here, because the cost is in the engine's boundary and not the language. The machine was busy, so read these as rough sizes.

| Operation | Node (V8) | Bun (JSC) |
|---|---:|---:|
| JavaScript reads a signal | 1.6 ns | 1.5 ns |
| JavaScript reads a number from WebAssembly | 3.4 ns | 1.5 ns |
| WebAssembly calls JavaScript | 11.6 ns | 6.3 ns |
| JavaScript sets a 16-character text | 1.7 ns | 1.1 ns |
| WebAssembly sets a 16-character text | 149.7 ns | 70.5 ns |

A component written in JavaScript holds JavaScript values and closures. Moving its signals into WebAssembly would add a crossing to every effect and make text updates 60 to 90 times slower, for a larger download. So stage 1 output runs on the official `svelte` runtime.

## Stage 1: the compiler

### Scope

The goal is the whole Svelte 5 compiler. It always behaves like the official compiler with `runes: true`.

- **In scope:** the full template syntax, TypeScript, client and server output, `.svelte.js` and `.svelte.ts` modules, scoped CSS, warnings and errors, source maps, `dev` and `hmr` output.
- **Also in scope:** the public `parse`, `parseCss`, `compileModule`, `preprocess`, `migrate`, `print` and `VERSION`, and syntax that Svelte 5 deprecates but still accepts in runes mode, such as `<slot>` and `on:click`.
- **Not in this stage:** [legacy mode](#legacy-mode) (`export let`, `$:`). Old syntax gives the errors the official compiler gives in runes mode.
- **Nothing comes from Svelte's compiler:** it is not a dependency and there is no fallback to it. What we can't do is an error that says so. Only the tests use it, as the judge.
- **Stays in JavaScript:** calling the user's functions, such as preprocessors. Finding the tags, replacing them and merging the maps is Blood.
- **Target:** one pinned Svelte version at a time, starting with 5.63.0. The output imports `svelte/internal/client`, which is private and changes between releases, so the compiler and runtime versions must match.

### Options and modes

These rules decide how a file is compiled, so they have to match exactly:

- **Runes mode:** always on. The official compiler puts a file that uses no runes in legacy mode unless told otherwise, so for those files our output matches its output with `runes: true`, not its default. `runes: false`, as an option or in `<svelte:options>`, is an error.
- **Unknown options:** any other attribute on `<svelte:options>` is the error `svelte_options_unknown_attribute`.
- **Script language:** only `lang="ts"` changes the parser. Every other value is parsed as JavaScript, with no warning.

### Pipeline

```text
source bytes
  -> template parser --+-> JavaScript/TypeScript parser   (scripts, expressions)
                       +-> CSS parser                     (style)
  -> analysis    scopes, bindings, runes, validation, accessibility, CSS pruning
  -> transform   client or server output tree
  -> printer     JavaScript, CSS, source maps
```

- **Trees are flat.** Each tree is a `Vec` of small fixed-size nodes plus a `Vec<u32>` for child lists. A node is a `u32` id.
- **Analysis writes tables, not trees.** Facts such as "this binding is `$state` and is reassigned" live in arrays keyed by node or binding id.
- **The transform adds to the same tree.** An output node is either new or a source node that stays as it is. A node that has to change is copied. This follows Svelte's own structure, which makes differences easy to trace.
- **The printer copies the layout of `esrap`**, the printer Svelte uses. Byte-identical output makes every mismatch a plain text diff.
- **Offsets are UTF-8 bytes inside, UTF-16 at the edge.** Svelte reports UTF-16 positions, so they are converted once on output, and only for files with non-ASCII text.

```blood
@derive(Copy)
pub struct Node {
    pub kind: Kind
    pub flags: u16
    pub start: u32
    pub end: u32
    pub a: u32
    pub b: u32
    pub c: u32
}

pub struct Tree {
    pub source: Vec<u8>
    pub nodes: Vec<Node>
    pub lists: Vec<u32>
    pub root: u32
}
```

### Packages

| Package | Contents |
|---|---|
| `runes.js` | JavaScript and TypeScript lexer, parser, scopes. Starts from `ichor`'s syntax package. |
| `runes.css` | CSS parser, selector matching, scoping |
| `runes.template` | Svelte template parser |
| `runes.analyze` | Bindings, runes, validation, accessibility, warnings and errors |
| `runes.transform` | Client and server transforms |
| `runes.print` | `esrap`-compatible printer, source maps |
| `runes.format` | The public `print`: whole trees of `parse`, or of a user, back into source |
| `runes.preprocess` | Finds and replaces the tags that preprocessors get, for `preprocess` |
| `runes.sourcemap` | Writes source maps, and merges them with those of preprocessors |
| `runes.migrate` | Svelte 4 syntax to Svelte 5, for `migrate`. What it has to know about components without runes is in `legacy.blood` of `runes.analyze`, behind an option that only it uses. |
| `runes.compiler` | The whole compiler as one call, with options and results like those of `svelte/compiler` |
| `runes.wasm` | WebAssembly exports |
| `runes.cli` | Native command line for whole projects, one file per worker |
| `runes.phases` | Runs single phases over many files, for the comparisons in `tests/` |
| `npm/` | JavaScript wrapper with the `svelte/compiler` API |

Every package except the two programs, `runes.cli` and `runes.phases`, declares `caps: []`: a compiler library needs no files, network or clock.

### The WebAssembly boundary

One call per file: source and options go in as UTF-8, and one buffer comes out holding the code, maps, CSS and warnings. The module imports nothing from the host.

Some Svelte options are functions. The wrapper keeps them on the JavaScript side:

- `runes`, `css`, `customElement` and `customRenderer` only need the filename, so the wrapper calls them first and passes the answers in.
- `cssHash` needs the CSS text, so the call stops there and asks, and a second call goes on with the answer. The default hash is built in.
- `warningFilter` runs on the returned warnings.

A Blood trap can leave the module in an unknown state. The wrapper then throws an internal compiler error that names the file, discards the instance and starts a new one.

WebAssembly is the main build because one file covers every platform, `compile()` must be synchronous, and Blood's Windows support is experimental. A native Node addon can come later if measurements justify it.

### Using it

```js
// vite.config.js
import * as compiler from 'blood-runes';

export default defineConfig({
	plugins: [svelte({ compiler })]
});
```

The Vite plugin takes any object with the functions of `svelte/compiler`. The app keeps the `svelte` package for its runtime.

## How we know it's right

The official compiler is the judge at every stage.

| Check | Source | Pass means |
|---|---|---|
| Tree | `parse(source, { modern: true })` on every Svelte sample | Same JSON |
| Printer | `esrap` on real JavaScript files | Same bytes |
| Diagnostics | `validator` (356 samples), `compiler-errors` (183) | Same codes, messages and positions |
| Code | `snapshot` (38), then real components | Same bytes |
| CSS | `css` (192) | Same bytes |
| Behaviour | `runtime-runes` (1,540), `server-side-rendering` (141), `hydration` (88) | Svelte's own tests pass with our compiler swapped in |
| Maps | `sourcemaps` (29) | Same mappings |
| Robustness | Blood property tests and fuzzing | No input traps, and printed code parses back to the same tree |

Counts are sample folders in Svelte's `main` branch. Both compilers run with `runes: true`. In Svelte's own suites, a component in legacy mode still goes to Svelte's compiler, and the run says how many did. There is no list of known failures: any difference fails CI, except the few on purpose that `tests/api.mjs` knows by name.

## Stage 2: Blood components

```svelte
<script lang="blood">
	let count: i64 = $state(0)
	let double = $derived(count * 2)

	fn add() { count += 1 }
</script>

<button onclick={add}>{count} doubled is {double}</button>
```

Blood can't store closures, but a compiler doesn't need them. It knows every piece of state, every effect and every event handler, so it can generate:

- a `State` struct with one typed field per `$state`, and a bit per field for "changed"
- an `Event` enum with one case per handler, and one function that matches on it
- one plain function per `$derived`, `$effect` and template update, run when the bits it reads are set

There is no signal graph on the heap and no dependency tracking while the program runs. Lists and nested components need per-item state, which is the hard part of this stage and needs its own design.

**Browser:** updates are written to one command buffer in WebAssembly memory, and a small JavaScript host applies them in a single call per flush. That avoids the per-update crossing cost measured above.

**Native:** Blood's `ui` package already uses this shape, with a `draw(state, view)` function and an `on(state, message)` function. A template becomes `draw` and the `Event` enum becomes the message type.

A Blood component stays a standard `.svelte` file: the same template syntax, runes and scoped styles. Expressions in its template are Blood too, because they use the script's typed values. How Blood and JavaScript components pass props, events and snippets to each other in one app is not designed yet.

This stage starts with a hand-written counter and keyed list, compared with the same components in Svelte. Their size and speed settle the design before the code generator is written.

## Stage 3: template languages

A file names its template language the way it already names its mode, with an option on `<svelte:options>`:

```svelte
<svelte:options template="blood" />
```

Leaving it out means standard Svelte. Each template language is a parser that produces the same template tree, so analysis and output are shared.

The official compiler rejects options it doesn't know, and editor tools built on it will too. Our wrapper has to read this option before anything else does, and editor support needs its own work. The name and value are not final.

## Legacy mode

Status: a design that waits for approval. Until its last step lands, the compiler has runes mode only, as [above](#options-and-modes).

Svelte 5 still compiles the syntax of Svelte 4: `export let`, `$:`, `$$props`, and variables that are state because the template uses them. An app needs this even if its own code has none of it, because it compiles the components of its npm libraries too. carbon-components-svelte (407 components), svelte-ux (106), svelte-motion (41) and lucide-svelte (1,687) are legacy in every file.

**The recommendation: compile the old syntax directly, as Svelte does, with the same bytes as the goal.** Don't rewrite it to runes first.

### Why not rewrite to runes

We have `migrate`, so rewriting first looks cheap. It gives the wrong result. Svelte's own `migrate`, followed by its own compiler with `runes: true`, was put in the place of its compiler for the `runtime-legacy` suite:

| | Samples that fail, of 1,212 |
|---|---:|
| Svelte's compiler | 0 |
| Rewritten to runes | 668 |
| Rewritten, and with `componentApi: 4` so that the tests can set props from outside | 186 |

The 186 are partly syntax that a better rewriter could handle, and partly behaviour that runes don't have: `beforeUpdate` and `afterUpdate` are errors in runes mode, an `{#each}` item can't be assigned to, `$:` statements run before the template and in the order of their dependencies, and changing an object updates everything that reads the variable. The output could never have the same bytes either, so we would lose the check that finds most of our bugs.

Direct compiling is also less work than it looks:

- **The runtime is done.** The output calls `$.mutable_source`, `$.legacy_pre_effect` and the like, which are in the `svelte` package.
- **Most of the analysis is done.** `migrate` needed it. With that analysis turned on for the 1,661 components of `runtime-legacy`, and for 789 of published libraries, every scope, every kind of binding and the order of all `$:` statements is the same as Svelte's. What differs is warnings, two fields (`needs_props` and exports) and the metadata of 8 nodes.
- **The output is the real work.** Svelte's client output looks at the mode, or at something only legacy mode has, in 67 lines of 16 files, and its server output in 19 lines of 6.

### Which mode a component has

The same rule as Svelte's, for each component by itself. The first that applies decides:

1. `<svelte:options runes={…}>`
2. the `runes` option, which can be a function of the filename
3. runes mode if the component uses a rune, or has an `await` outside of functions in the instance script or the template
4. legacy mode

Modules (`.svelte.js`) always have runes. `metadata.runes` in the result says what was chosen.

**This changes our default.** A component that uses no runes and none of the old syntax compiles in runes mode today, and will compile in legacy mode, as with Svelte. Its output then imports `svelte/internal/flags/legacy`, and a plain `let` that is assigned to and used in the template becomes state. In the libraries of the benchmark that is 17 of 1,213 components. `runes: true` brings back what we have now. We don't add an option of our own for it: the promise is that `blood-runes` can replace `svelte/compiler` without surprises.

There is a third state inside. Svelte calls a component `maybe_runes` if nothing in it is old syntax and nobody asked for legacy mode. Its expressions are then not wrapped in reads of all their dependencies. `Legacy.maybe_runes` has this already.

### What changes, by package

| Package | Change |
|---|---|
| `runes.analyze` | `Options` gets `runes`, `accessors` and `immutable`. The mode is found for every component, and `migrate` only keeps its own oddities. `Legacy` gets what the output needs: `immutable`, the first old syntax (for `legacy_mode_deprecated`), the sources of each `$:` variable and `{#each}` list, and the variables that a `<select bind:value>` invalidates. The warnings that only one mode has, and the old spelling of `svelte-ignore` codes. |
| `runes.transform` | See below |
| `runes.compiler`, `runes.wasm` | The three options in the request, the mode in the result. `legacy_mode_unsupported` goes away. |
| `runes.cli` | Finds the mode for each file. A new flag `--runes` is the option `runes: true`. |
| `runes.migrate` | Nothing, but it shares the analysis, so its tests guard it |
| `npm/` | Passes the options on and returns `metadata.runes` |

The parsers, the printer, CSS, source maps and `runes.format` don't change.

In `runes.transform`, a branch that Svelte has inside a function stays inside ours. Code that is only for legacy mode goes in two new files, `client_legacy.blood` and `server_legacy.blood`. The parts:

| Old syntax | In the browser | On the server |
|---|---|---|
| `export let x = 1` | `$.prop(…)`, always with a getter | `$.fallback($$props['x'], 1)`, and `$.bind_props` at the end |
| `let x` that is state | `$.mutable_source`, with `$.set` and `$.mutate` | a plain variable |
| `$:` | `$.legacy_pre_effect(dependencies, body)` in sorted order, then `$.legacy_pre_effect_reset()` | labelled statements in sorted order |
| `$$props`, `$$restProps` | `$$sanitized_props`, `$.legacy_rest_props` | `$.sanitize_props`, `$.rest_props` |
| Calls and members in the template | the dependencies are read first, some with `$.deep_read_state` | nothing |
| Changing an `{#each}` item | writes to the list and calls `$.invalidate_inner_signals` | nothing |
| Changing an imported object | `$.reactive_import` | nothing |
| Computed values | `$.derived_safe_equal` instead of `$.derived` | nothing |
| `bind:` on a component | adds `$$legacy: true` | the same as in runes mode |
| Lifecycle | `$.init()` before the template, `$.push($$props, false)` | nothing |
| `accessors`, `immutable` | getters and setters on the component, sources that compare with `===` | nothing |

This fits the design that we have. `Transform` gets a case for `$$props` and one for a changed import, `EachItem` gets the list of what to invalidate, and the questions `is_state_source`, `is_prop_source` and `accessors()` get the mode. Dev and HMR output need no design of their own, because they go through the same code.

### How it is checked

As with runes mode, there is no list of known failures.

| Check | Change | Pass means |
|---|---|---|
| `tests/analysis.mjs`, `tests/output.mjs`, `tests/command.mjs` | Svelte runs without `runes: true`, and the phases print the `$:` statements | Same analysis and same bytes |
| `tests/api.mjs` | `runes` is picked from unset, `true` and `false`, with random `accessors` and `immutable`. Files with `runes={false}` are no longer skipped. | Whole results are the same: code, maps, CSS, warnings, errors, `metadata` |
| Svelte's suites | `tests/suites/compiler.js` no longer calls Svelte's compiler at all | All of `runtime-legacy` (3,312 tests) and the legacy parts of the other suites pass with only our compiler |
| Libraries | A new `tests/libraries/package.json` pins the eight old libraries. The benchmark keeps its own list, so that its numbers stay comparable. | Whole results are the same with random options |
| Damaged files | The same, with `--damage` | No traps, same errors |
| `tests/migrate.mjs` | None | Still the same bytes |

### Order of the work

One commit or more for each step, in one pull request. Nothing changes for users until step 4, and each step has its own check.

1. **Analysis.** Options, mode, the missing facts and warnings. Done when `tests/analysis.mjs` finds no difference in legacy mode, over Svelte's samples and the libraries.
2. **Client output**, with `dev`, `hmr`, `accessors`, `immutable` and custom elements. Done when `tests/output.mjs` finds no difference for the client.
3. **Server output.** The same for the server.
4. **The switch.** The request, the npm package and the command find the mode, `legacy_mode_unsupported` goes, and the suites, `tests/api.mjs` and the libraries run on GitHub. The rest of this document and `docs/` change with it, and the version becomes 0.2.0 because the default changes.

Until step 4, asking for legacy mode is the same clear error as now.

### Risks

| Risk | Response |
|---|---|
| The new default changes the output of components that compile today | It is what Svelte does. Say so in the release notes, and name `runes: true`. |
| A change for legacy mode breaks runes mode | The checks of runes mode stay as they are and run at every step |
| Order matters more: `$:` statements, dependencies and invalidations are written in the order in which Svelte's sets were filled | Lists that keep insertion order, never sets of ids. Byte comparison finds the rest. |
| Svelte has oddities that apps can depend on. An object imported by the instance script updates the template when it changes, but not if the `import` follows `<script>` without white space. | Copy them, with a comment that says so |
| `legacy_dependencies` goes over every `$:` statement for each variable, which is slow in a big component | Store the sources of a variable when its statement is visited, as Svelte does |
| Svelte's samples are small and libraries are not | The libraries above are part of the checks, not a one-time test |
| Legacy mode goes away in a later Svelte | The two new files and `legacy.blood` go with it. Branches on the mode are easy to find, because they all ask the same question. |

## Build order

Each step ends with something that runs.

0. **Prove the toolchain.** Done, see [the results](#step-0-results).
1. **Printer.** All of JavaScript, with the same bytes as `esrap`.
2. **Parsers.** TypeScript, the full template syntax and CSS. Every Svelte sample gives the same tree.
3. **Analysis.** Scopes, runes, validation and accessibility. Same warnings and errors.
4. **Client output.** Every node type. Snapshots, then `runtime-runes`, then real components.
5. **Server output, CSS and source maps.** After this it can replace `svelte/compiler` for Svelte 5 apps.
6. **Speed.** Compare with the official compiler on the same components, and optimise what the profile shows.
7. **Blood components.** Stage 2.
8. **Template languages.** Stage 3.

[Legacy mode](#legacy-mode) can follow any time after step 6.

Each phase is ported in full before the next one starts. A phase is done when its row in [the checks](#how-we-know-its-right) passes, not when one example works.

## Risks

| Risk | Response |
|---|---|
| A Blood release breaks our code | Pin the version. Upgrade in a separate change with the full comparison run. |
| Blood compiler bugs. Its ownership checker has known gaps, and wasm32 has open bugs such as [pointer fields laid out as 8 bytes](https://github.com/anomalyco/blood/issues/654). | Pass only integers and byte slices across the boundary. Report bugs upstream with small examples; the project doesn't take outside pull requests. |
| Svelte releases often and its internals move | Pin one version. Keep the port close to Svelte's file structure so upstream diffs map across. |
| TypeScript syntax is large | Svelte only strips types, so we parse and discard them. No type checking. |
| WebAssembly turns out no faster than V8 on this workload | Measure after each step. The native command line still gains from running files in parallel. |
| Building Blood needs more memory than a small machine has | A first build peaked at 1.2 GB in one process with almost no code of ours. Measure again as the compiler grows. |

## Decisions

| Decision | Instead of | Why |
|---|---|---|
| Compiler first | Runtime first | JavaScript components gain nothing from a WebAssembly runtime |
| Byte-identical output | Output that behaves the same | A text diff finds bugs that behaviour tests miss |
| Start from `ichor`'s parser, copied in | A new JavaScript parser | It already handles nearly all of the language, and CC0 allows it. TypeScript, Svelte, CSS, analysis and output are all new work. |
| Copy it in | A Git dependency | It is new, changes quickly and needs TypeScript added throughout |
| Runes only until parity | Legacy mode too | The target is Svelte 5. Legacy syntax appeared in 1 of 400 sampled components |
| Whole phases | One component through every phase | Each phase can be checked against the official compiler on its own |
| WebAssembly package | Native addon per platform | One file for every platform |

## Step 0 results

Blood 0.0.19 on Linux arm64 (Apple M1 Max, 16 KB pages), Clang 23.1.5, Node 26 and Bun 1.5.

| Question | Answer |
|---|---|
| Does the prebuilt compiler run with 16 KB pages? | Yes |
| Can text cross both ways? | Yes, including non-ASCII, empty and 3 MB inputs, in Node and Bun |
| How big is the module? | 19.7 KB, 7.7 KB gzipped, with no host imports |
| How long do builds take? | About 6.5 s for the first, which compiles the parts of the standard library in use. 0.15 s or less after that. |
| How much memory? | 1.2 GB for the largest process of the first build, under 130 MB for later builds, checks and tests |
| Does memory stay flat? | Yes. 3,000 simulated files of about 27,000 nodes held at 3 MB. An arena per file made no real difference, so we don't need one yet. |
| Can a struct field hold a function? | A bare `fn`, yes. Calling one works when the list is read by index, but the ownership checker refuses it inside `for x in list`. Closures are refused, as documented. |
| What does a trap look like to JavaScript? | A `WebAssembly.RuntimeError`, with a code readable from the module's memory |

**The linker must be as new as Clang.** WebAssembly release builds always use link-time optimisation, and an older `wasm-ld` can't read newer Clang's output. `npm/tools/wasm-ld` finds a suitable one on the PATH or inside an installed Rust toolchain.

The `build` and `test` scripts in `npm/package.json` need Blood on the PATH.

## Licences

Svelte is MIT and this is a port of its compiler, so its notice ships with ours. `ichor` is CC0. Blood is MIT.
