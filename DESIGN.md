# Blood Runes design

Blood Runes is Svelte 5 written in [Blood](https://github.com/anomalyco/blood). It is built in three stages, in this order:

1. **The compiler, one-to-one.** `.svelte` in, the same JavaScript and CSS as the official compiler out. It ships as one WebAssembly module and plugs into existing Vite and SvelteKit apps.
2. **Blood components.** `<script lang="blood">` with runes in an ordinary `.svelte` file, compiled to WebAssembly.
3. **Template languages.** A per-file option that names the template language, so there can be alternatives to Svelte's own syntax.

The compiler is the core and comes first. It has an exact definition of correct (the official compiler's output), it is useful by itself, and the later stages need its parser and analysis.

Status: the compiler works, and passes Svelte's own tests through the npm wrapper. [README.md](README.md) has the state of each part.

## What the research found

| Finding | Effect on the design |
|---|---|
| Blood's compiler, standard library and `wasm32-unknown-unknown` target are public. The latest release is 0.0.26, with a Linux arm64 build. | We can start now. |
| Blood is pre-alpha and promises no compatibility before 1.0. | Pin the compiler version and upgrade on purpose. |
| Blood closures can't be stored in a local or a field. Every Svelte effect and derived stores its function. | The signals runtime can't be ported as it is. Stage 2 uses generated functions and numbers instead. |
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

How much could a faster runtime win at all? At most the distance to JavaScript written by hand that changes the DOM directly. Milliseconds in Chromium for a table with three columns, medians of four alternating rounds, with Svelte 5.63.0:

| Change | Svelte, script alone | By hand, script alone | Svelte, with layout | By hand, with layout |
|---|---:|---:|---:|---:|
| Create 1,000 rows | 5.4 | 3.8 | 29.3 | 28.2 |
| Create 10,000 rows | 60.2 | 38.9 | 288.6 | 283.4 |
| Change the text of 100 of 1,000 rows | 0.4 | 0.2 | 8.1 | 8.0 |
| Swap 2 of 1,000 rows | 0.5 | 0.1 | 2.7 | 2.6 |
| Select a row, 100 times | 25.1 | 0.1 | 25.1 | 0.2 |

Most of the time is the browser's layout, so a runtime that costs nothing would make the first four 1 to 4% faster. The last one is slow because 1,000 rows compare themselves with the selection, in functions of the component. These stay JavaScript wherever the signals are.

## Stage 1: the compiler

### Scope

The goal is the whole Svelte 5 compiler, for components with runes and for those in the syntax of Svelte 4.

- **In scope:** the full template syntax, TypeScript, client and server output, `.svelte.js` and `.svelte.ts` modules, scoped CSS, warnings and errors, source maps, `dev` and `hmr` output.
- **Also in scope:** the public `parse`, `parseCss`, `compileModule`, `preprocess`, `migrate`, `print` and `VERSION`, and syntax that Svelte 5 deprecates but still accepts in runes mode, such as `<slot>` and `on:click`.
- **Legacy mode:** `export let`, `$:` and the rest of the syntax of Svelte 4, with [a design of its own](#legacy-mode).
- **Nothing comes from Svelte's compiler:** it is not a dependency and there is no fallback to it. What we can't do is an error that says so. Only the tests use it, as the judge.
- **Stays in JavaScript:** calling the user's functions, such as preprocessors. Finding the tags, replacing them and merging the maps is Blood.
- **Target:** one pinned Svelte version at a time, starting with 5.63.0. The output imports `svelte/internal/client`, which is private and changes between releases, so the compiler and runtime versions must match.

### Options and modes

These rules decide how a file is compiled, so they have to match exactly:

- **Runes mode:** each component shows by itself if it has runes, unless an option says so. [Legacy mode](#which-mode-a-component-has) has the rule.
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
| `runes.migrate` | Svelte 4 syntax to Svelte 5, for `migrate`. What the old syntax means comes from `legacy.blood` of `runes.analyze`, as for the compiler. |
| `runes.compiler` | The whole compiler as one call, with options and results like those of `svelte/compiler` |
| `runes.blood` | Lowers a component with Blood to an ordinary one and a program |
| `runes.bridge` | The format of values between a program and JavaScript. It is built into programs, not into the compiler. |
| `runes.wasm` | WebAssembly exports |
| `runes.tsx` | Turns a component into TypeScript, as `svelte2tsx` does |
| `runes.draft` | Edits a source text and keeps track of where each piece is from. For `runes.migrate` and `runes.tsx` |
| `runes.check` | [The type checker](#type-checking) |
| `runes.lsp` | [The language server](#the-language-server) |
| `runes.cli` | Native command line for whole projects, one file per worker |
| `runes.phases` | Runs single phases over many files, for the comparisons in `tests/` |
| `npm/` | JavaScript wrapper with the `svelte/compiler` API |

Every package except `runes.check`, `runes.lsp` and the two programs, `runes.cli` and `runes.phases`, declares `caps: []`: a compiler library needs no files, network or clock.

### The WebAssembly boundary

One call per file: source and options go in as UTF-8, and one buffer comes out holding the code, maps, CSS and warnings. The module imports nothing from the host.

Some Svelte options are functions. The wrapper keeps them on the JavaScript side:

- `runes`, `css`, `customElement` and `customRenderer` only need the filename, so the wrapper calls them first and passes the answers in.
- `cssHash` needs the CSS text, so the call stops there and asks, and a second call goes on with the answer. The default hash is built in.
- `warningFilter` runs on the returned warnings.

A Blood trap can leave the module in an unknown state. The wrapper then throws an internal compiler error that names the file, discards the instance and starts a new one.

WebAssembly is the main build because one file covers every platform, `compile()` must be synchronous, and Blood's Windows support is experimental. A native Node addon can come later if measurements justify it.

### Releases

A release has the npm package `blood-runes`, and the `runes` command for Linux x64 and arm64, Alpine x64 and arm64, macOS arm64 and x64 and Windows x64, as archives and as npm packages.

**The same source gives the same .wasm on every machine**, so anybody can check that a release comes from it. Three things were in the way:

- Clang and the linker were those of the machine, and every version makes another module. They are pinned by checksum now.
- Blood names object files after a hash that has the path of Clang in it, and ThinLTO uses the names when it chooses what to inline and in which order. `tools/wasm-ld` numbers them instead.
- What Blood keeps from earlier builds can change the result. `tools/build-wasm.sh` always starts from nothing.

`build.yml` builds the module on Linux and macOS and compares. On Windows the script for the linker doesn't run. The native programs get no such promise: they depend on the Clang and the C library of the system that built them. For them there is a signed statement of the workflow that built them.

**The command is built for old machines.** It uses `BLOOD_CPU=generic`, because Blood's default crashes on x64 CPUs from before 2013 and on arm64 without Armv8.2, and there is no measurable difference in speed: 146 ms against 141 for 1,213 components on x64, 217 against 216 on arm64 and 205 against 212 on macOS, all within the noise. On Linux it is built with glibc 2.28.

**Linux has two programs**, one for glibc 2.28 or newer and a static one with musl, for Alpine and older systems. The static one alone would do, but it is slower: 319 ms against 244 for 2,030 components with 4 threads on x64, and 245 against 206 on arm64. The threads wait for each other in musl's allocator. Another allocator could help, but TypeScript takes most of the time of a check. Blood's compiler has no build for Alpine, so there are no types in Blood code in editors there.

Both are in the same npm package, and the starting script takes one. A package for musl would be half as big, but not every package manager looks at the C library, and each new name on npm has to be published by hand first.

**`@blood-runes/cli` installs the command with npm.** Each platform has a package with the program, and npm only installs the one that fits. A small script starts it, which adds 26 ms. It is not a part of `blood-runes`, for two reasons:

- `blood-runes` needs the exact version of Svelte that it is a port of. `runes check` works with any Svelte 5, and npm would refuse to install it in most projects.
- Everybody who only uses the Vite plugin would download 2.3 MB more, on top of 1.5 MB.

There is no install script that puts the program in the place of the starting one, as `esbuild` has. It would save those 26 ms, but many projects don't allow install scripts.

| Not done | Why |
|---|---|
| Windows on arm64 | Blood can compile for it, but does not test that on every change, and neither could we |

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
| Behaviour | `runtime-runes` (1,540), `runtime-legacy` (1,212), `server-side-rendering` (141), `hydration` (88) | Svelte's own tests pass with our compiler swapped in |
| Maps | `sourcemaps` (29) | Same mappings |
| Robustness | Blood property tests and fuzzing | No input traps, and printed code parses back to the same tree |

Counts are sample folders in Svelte's `main` branch. Both compilers get the same options, with every way to set `runes`. Svelte's own suites run with our compiler alone. Any difference fails CI, except [the kinds](docs/differences.md) that `tests/api.mjs` knows by name. Svelte's own suites leave out one test, which fails with Svelte's compiler too.

## Stage 2: Blood components

```svelte
<script lang="blood">
	let count: i64 = $state(0)
	let double: i64 = $derived(count * 2)

	fn add() { count += 1 }
</script>

<button onclick={add}>{count} doubled is {double}</button>
```

A Blood component stays a standard `.svelte` file: the same template syntax, runes and scoped styles. The script and the expressions in the template are Blood. The script compiles to WebAssembly and holds the state. **The DOM stays with Svelte's own runtime.**

### What the first step measured

A counter and a keyed list, written by hand in each shape, with the same operations and markup. Chromium on Linux x86-64, median time in ms for 1,000 rows, until the DOM is updated and before layout:

| Operation | Svelte, `$state` | Svelte, `$state.raw` | Blood, a call per cell | Blood, a snapshot per update | Blood, own DOM host |
|---|---:|---:|---:|---:|---:|
| Counter, one click | 0.008 | 0.008 | 0.008 | 0.008 | 0.002 |
| Create 1,000 rows | 8.4 | 5.0 | 7.5 | 4.9 | 2.9 |
| Change every 10th | 0.2 | 0.3 | 2.7 | 0.4 | 0.1 |
| Select a row | 0.4 | 0.3 | 0.6 | 0.2 | 0.0 |
| Remove a row | 1.6 | 0.1 | 2.0 | 0.2 | 0.0 |

- **A call per cell** is slow, as the numbers for the boundary said, and unsafe: a row that is about to go can still ask for an index that the list no longer has.
- **A snapshot per update** crosses once: one call writes all values of all rows into one buffer. JavaScript keeps the row objects whose values are the same, so Svelte only touches the rows that changed.
- **A DOM host of our own**, the command buffer this design first had, saves about 2 ms per 1,000 rows. It would have to rebuild transitions, bindings, hydration, server rendering, snippets and everything else of Svelte's runtime, and JavaScript components could not be used inside it.
- **Size** is where Blood is worse: a small component is 30 to 35 KB of WebAssembly, 13 to 15 KB with gzip, before it does anything. The same component in Svelte is under 1 KB.

So the snapshot was chosen. The numbers from generated code are in [the docs](docs/blood-components.md#when-to-use-it): 13 to 26 KB with gzip for a component alone, and lists close to `$state.raw`.

### Pipeline

```text
Counter.svelte
  -> runes.blood    lowers it to  1. an ordinary Svelte component in JavaScript
                                  2. a Blood program
  1 -> the compiler of stage 1 -> client or server JavaScript, CSS, source map
  2 -> `blood build`, which the Vite plugin runs -> WebAssembly
```

Lowering works like a preprocessor. It replaces the script and each Blood expression, leaves everything else, and has a source map for what it did. Stage 1 then compiles the result as it is, so every template feature, the server output and the scoped styles are the ones that Svelte's tests cover. Errors, warnings, source maps and the places in development output are translated back to the file. Components in JavaScript or TypeScript never pass through any of this.

In the lowered component each `$state` and each prop is a signal that only counts changes. `{count * 2}` becomes a function that reads the signals that the expression depends on and asks the program for the value:

```js
let b$count = $state.raw(0);
const b$0 = () => (b$count, b$.value(0));
```

### The program

- A `State` struct with one typed field per `$state`, prop and `$derived`. Each instance of the component owns one.
- Functions of the script get the state as a parameter if they need it, `mut` if they change it. The compiler finds out which, also through other functions.
- Every change sets a bit for its variable. A call from JavaScript returns the bits, and only those signals count up. A number, `bool` or `str` that ends up with the value it had doesn't count.
- A `$derived` is calculated when something reads it after a change, and kept until the next change.
- An `{#each}` is one function that writes the key and values of each row. It follows the `{#if}` blocks inside, so an expression in a branch that is not shown never runs.
- The module imports nothing. Calls to JavaScript, such as a callback prop, are written into the answer, and happen as soon as the Blood function returns. That is why they can't return a value.

What an expression depends on is known from the source and not from running it. It can be more than what Svelte would see: `$effect { if a { log(b) } }` also runs when `b` changes while `a` is false.

### Decisions

| Question | Decision | Why |
|---|---|---|
| Who runs `blood build`? | A Vite plugin, `blood()` from `blood-runes/vite`. The compiler stays WebAssembly without imports and only writes the Blood source. | Compiling a component must stay synchronous and work everywhere. |
| What do users install? | Blood, Clang 21 or newer and a `wasm-ld` at least as new as it. Only where the app is built: the output needs none of them. | They are what Blood itself needs. |
| How does it link on Windows? | With `wasm-ld.exe` itself: the one next to Clang, on the PATH, or in a Rust toolchain. `tools/wasm-ld` chooses one elsewhere. | Windows can't start a script as a program. Blood asks for the same stack as the script. |
| No toolchain? | The build stops with an error that says what is missing. There is no fallback. | Any other result would be a component that doesn't work. |
| One module per component, or one for the app? | One per component in development. In a build, one that they share and a small one for each, see [Sharing](#sharing). | Quick rebuilds, code splitting, and Blood's library once. |
| Which build? | Always `--release`, with `--opt s` unless the plugin is told otherwise | `--dev` makes invalid WebAssembly in Blood 0.0.19. |
| How do values cross? | In a small binary format that describes itself. Numbers, `bool`, `str`, `Option`, `Vec`, tuples, and structs and enums of the script. | It is smaller and faster than JSON, and keeps big integers exact. A value of the wrong type is an error that names it. |
| Props | Declared with types: `let { start, label = "x" }: { start: i64, label: str } = $props()`. They are copied in when they change. | Blood needs types, and has no view of JavaScript objects. |
| Events and callbacks | A handler is a function of the script or an arrow with Blood inside. A callback prop has a type such as `(i64) -> ()`. Fields of the event, such as `event.key`, are read in JavaScript and passed in. | It looks like Svelte. |
| Snippets and child components | Both work in both directions. A `Snippet` prop stays in JavaScript, and only its arguments are Blood values. | The lowered component is an ordinary one. |
| JavaScript from Blood | `import { save } from './storage.js'`, then `save(text)` | Blood has no imports of its own, so the syntax is free. |
| Server rendering | The same module runs on the server, where it is part of the JavaScript. Hydration is Svelte's. | The same program gives the same values. |
| Loading | In the browser the module is a file of its own, which the component's JavaScript waits for with top-level `await`. | Components are created synchronously. |
| Errors in Blood code | The plugin asks for JSON, translates each place through a table that lowering made, and shows the lines of the `.svelte` file. | The generated program is not what someone wrote. |
| Hot reload | A change makes a new module with a new name, and Svelte's own hot reload replaces the component. State starts again, as in Svelte. | |
| A trap, such as an index out of range | An error with the reason. That instance of the program is given up, and components created later get a new one. | After a trap its memory can't be trusted. |
| Something not supported | A compile error at its place | Never wrong output without a word. |

### Sharing

A counter is 21 KB of WebAssembly, and 4 KB of it is the counter. The rest is memory management, texts and numbers from Blood's library, which is the same in every component. So `vite build` builds the programs of an app together, as namespaces of one package, and `npm/src/split.js` takes the linked module apart:

- A function goes into the shared module if three components can reach it, and at least an eighth of all. The other functions go to each component that reaches them, so a few exist twice. With a limit of two instead of three, the shared module of 19 components is 21% larger and the total only 4% smaller.
- Functions that are called through the table are always shared, because who calls them can't be seen. Shared code therefore never needs a component's module, and imports only go one way.
- All data stays in the shared module.
- An instruction that the splitter doesn't know stops the build, because what follows it can't be read with certainty.

**Each program still has a memory of its own.** The shared module is loaded and compiled once, and each component's program creates its own instance of it. A program that stops doesn't take others with it, as before.

With `--opt z`, 19 components went from 300 to 105 KB with gzip, and one build of 5 seconds replaces 19 builds.

**Why `--opt s`.** With `--opt z`, sorting 200,000 numbers took 7.7 ms in a component alone and 10.9 ms in an app, with the same code. Calls between the modules were not the reason: the joint module was as slow before it was split. The code calls a small function for each number, and V8 only inlines it when enough other functions in the module are small. Without V8's inlining, all variants took 10.6 ms. `--opt s` inlines it in the build. That costs 7% in size and takes about 7.5 ms everywhere.

The names of the files depend on their content, which is only known when all components have been read. Until then the code holds a placeholder with the length of Vite's own.

The packages are `runes.blood`, which lowers, and `runes.bridge`, a small Blood library with the format of the values that every program is built with.

**Native windows** through Blood's `ui` package are not part of this. The program has no DOM in it, so a `draw(state, view)` can be added next to it.

## Stage 3: template languages

A file names its template language the way it already names its mode, with an option on `<svelte:options>`:

```svelte
<svelte:options template="blood" />
```

Leaving it out means standard Svelte. Each template language is a parser that produces the same template tree, so analysis and output are shared.

The official compiler rejects options it doesn't know, and editor tools built on it will too. Our wrapper has to read this option before anything else does, and editor support needs its own work. The name and value are not final.

## Legacy mode

Status: done. The components of the old libraries below and all of Svelte's suites give the same results as with Svelte's compiler.

Svelte 5 still compiles the syntax of Svelte 4: `export let`, `$:`, `$$props`, and variables that are state because the template uses them. An app needs this even if its own code has none of it, because it compiles the components of its npm libraries too. carbon-components-svelte (407 components), svelte-ux (106), svelte-motion (41) and lucide-svelte (1,687) are legacy in every file.

**We compile the old syntax directly, as Svelte does, with the same bytes as the goal.** We don't rewrite it to runes first.

### Why not rewrite to runes

We have `migrate`, so rewriting first looks cheap. It gives the wrong result. Svelte's own `migrate`, followed by its own compiler with `runes: true`, was put in the place of its compiler for the `runtime-legacy` suite:

| | Samples that fail, of 1,212 |
|---|---:|
| Svelte's compiler | 0 |
| Rewritten to runes | 668 |
| Rewritten, and with `componentApi: 4` so that the tests can set props from outside | 186 |

The 186 are partly syntax that a better rewriter could handle, and partly behaviour that runes don't have: `beforeUpdate` and `afterUpdate` are errors in runes mode, an `{#each}` item can't be assigned to, `$:` statements run before the template and in the order of their dependencies, and changing an object updates everything that reads the variable. The output could never have the same bytes either, so we would lose the check that finds most of our bugs.

The runtime for it is there already: the output calls `$.mutable_source`, `$.legacy_pre_effect` and the like, which are in the `svelte` package.

### Which mode a component has

The same rule as Svelte's, for each component by itself. The first that applies decides:

1. `<svelte:options runes={…}>`
2. the `runes` option, which can be a function of the filename
3. runes mode if the component uses a rune, or has an `await` outside of functions in the instance script or the template
4. legacy mode

Modules (`.svelte.js`) always have runes. `metadata.runes` in the result says what was chosen.

A component that uses no runes and none of the old syntax is in legacy mode too. Its output imports `svelte/internal/flags/legacy`, and a plain `let` that is assigned to and used in the template is state. In the libraries of the benchmark that is 17 of 1,213 components. Up to version 0.1.0 those were in runes mode, and `runes: true` still does that. There is no option of our own for it: the promise is that `blood-runes` can replace `svelte/compiler` without surprises.

There is a third state inside. Svelte calls a component `maybe_runes` if nothing in it is old syntax and nobody asked for legacy mode. Its expressions are then not wrapped in reads of all their dependencies. That is `Legacy.maybe_runes`.

### Where it is

`legacy.blood` in `runes.analyze` finds the mode and collects in `Legacy` what only this mode has: the `$:` statements in their order, what each `$:` variable and `{#each}` list is made from, what a `<select bind:value>` invalidates, and the first old syntax, for `legacy_mode_deprecated`. `runes.migrate` uses the same analysis.

In `runes.transform`, a branch that Svelte has inside a function stays inside ours. Code that is only for legacy mode is in two files, `client_legacy.blood` and `server_legacy.blood`. The parts:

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

`Context.is_legacy` is the one question that all branches ask. Dev and HMR output go through the same code.

### How it is checked

As with runes mode, there is no list of known failures.

| Check | What it does for this mode | Pass means |
|---|---|---|
| `tests/analysis.mjs`, `tests/output.mjs` | The phases with `-legacy` in their name let each component show its mode | Same analysis and same bytes |
| `tests/command.mjs` | Runs with and without `--runes` | Same bytes |
| `tests/api.mjs` | Picks `runes` from unset, `true` and `false`, with random `accessors` and `immutable`, also for damaged files | Whole results are the same: code, maps, CSS, warnings, errors, `metadata` |
| Svelte's suites | Never call Svelte's compiler | All tests pass |
| Libraries | `tests/libraries/package.json` pins eight in the old syntax. The benchmark keeps its own list, so that its numbers stay comparable. | Whole results are the same with random options |

### Risks

| Risk | Response |
|---|---|
| The default changes the output of components that version 0.1.0 compiled | It is what Svelte does. Say so in the release notes, and name `runes: true`. |
| A change for legacy mode breaks runes mode | The checks of runes mode stay as they are |
| Order matters more: `$:` statements, dependencies and invalidations are written in the order in which Svelte's sets were filled | Lists that keep insertion order, never sets of ids. Byte comparison finds the rest. |
| Svelte has oddities that apps can depend on. An object imported by the instance script updates the template when it changes, but not if the `import` follows `<script>` without white space. | Copy them, with a comment that says so |
| Svelte's samples are small and libraries are not | The libraries above are part of the checks, not a one-time test |
| Legacy mode goes away in a later Svelte | `legacy.blood` and the two files in `runes.transform` go with it. Branches on the mode are easy to find, because they all ask the same question. |

## Type checking

`runes check` does what `svelte-check` does. TypeScript 7.1 has content mappers: programs that it asks to turn a file into TypeScript, with a map of positions. `runes check` writes a tsconfig into `node_modules/.runes` that extends the project's own and names itself as the mapper, and starts TypeScript with it.

| Decision | Instead of | Why |
|---|---|---|
| Use TypeScript 7 | A type checker of our own | It is right by definition, and a native program. The slow parts of `svelte-check` were around it. |
| Its output as text | Its API | The API takes a request for every file. The text has everything but the ends of ranges, which the underlines show. |
| Same code and map as `svelte2tsx` | A simpler conversion | Every message about a type depends on the code around it, so only the same code gives the same messages |
| Workers that take requests in turn | A batch at a time | TypeScript sends its next requests while it waits for others, so a batch leaves threads idle |
| Read configs without running them | A helper in Node | Starting Node and loading Vite takes longer than the whole check. What can't be told is reported. |
| Leave out warnings that the project's Svelte lacks | All that 5.63.0 has | A check shouldn't ask for changes that the installed version doesn't know. `tools/since.mjs` finds the versions. |
| Turn off garbage collection in TypeScript when written in Go | Its default | Collecting took almost a third of its time. There is a limit of half the free memory for each run. With `--watch` it stays on, because the process does. |
| Watch with TypeScript's own `--watch` | Watch files and start again | It checks only what a change can reach, and already knows which files matter. That is half the time of a new check. We read its report when a round ends, and start over when a config changes. |
| Start `tsrs` again after each change on Windows | Its `--watch` | It has none there. We look for changes in the files ourselves, and `typescript` still watches. |
| Paths with `/` inside, also on Windows | Those of the system | TypeScript writes them that way. The output has `\`, and drives in lower case, as `svelte-check` does. |

`--incremental` keeps TypeScript's build information, and the compiler's findings with a hash of each component. A result must be the one of a new check, so both files start with a checksum and a key. The key has the hash of `runes` itself, the TypeScript, the version of Svelte, and the tsconfigs and Svelte config. With another key or a wrong checksum, the check starts from nothing. Two checks at once can't share the files, so the second one does without them. Without the option, build information of earlier checks is removed, because TypeScript believes it even if another version of `runes` converted the components.

`--no-tsconfig` runs the same programs, one for each tsconfig that is nearest to a component, and keeps only what they say about components. The components that turn out to be in none of them get a program with default options after that.

The mapper converts components before TypeScript asks for them. TypeScript has only a few conversions open at a time and waits for each, so a third of the processor had nothing to do while it read a project. What was converted ahead only counts if TypeScript sends the same text.

In Windmill, TypeScript would take 2.9 seconds even if conversions took no time, and a whole check takes 3.6. More speed has to come from TypeScript, or from checking only what changed, as `--watch` does. Keeping conversions for `--incremental` would save half a second there, for 47 MB in `node_modules` and one more cache that could be wrong.

**The CSS checks of editors are left out.** `svelte-check` takes them from `vscode-css-languageservice`. In 20,438 components of 20 open source projects they give 54 warnings and no errors: 40 for `@apply`, `@variant` and `@reference`, which Tailwind knows, 9 for a prefix without the standard property, 3 for empty rules and 2 for properties that browsers do know. None is a mistake that changes a page. What they would find is a typo in the name of a property while someone writes it, and editors show that already.

A component with Blood becomes the declaration of a component with the types of its props.

### The language server

`runes lsp` stands between the editor and TypeScript's own language server, which reads components through our content mapper. `typescript` 7.1 and `tsrs` both have that server, with the same abilities, and both take the mapper there.

We tried two arrangements on the projects in `tests/check`:

| Arrangement | Result |
|---|---|
| The editor's TypeScript server uses our mapper, and our server runs next to it | It needs an entry in every tsconfig, and an editor that runs TypeScript 7 and lets it start the mapper. Problems keep the terms of the converted code: a wrong store is "Virtual code produced by the content mapper has problems", at the first character. |
| Our server starts TypeScript's and passes requests on | It needs no changes to the project, and only a client for language servers in the editor. |

| Decision | Instead of | Why |
|---|---|---|
| Stand in between | Two servers next to each other | See above |
| Give TypeScript each tsconfig as unsaved text, with our mapper added | The tsconfig in `node_modules/.runes` of `runes check` | A server looks for the `tsconfig.json` above a file and takes no other. As an open document it can have any content, and the file stays as it is. |
| Add only `node_modules/.runes` to the open folders | The folder of `node_modules` | TypeScript starts mappers in open folders only. This one has no other mapper than ours. |
| Compile in the server, on each change | Leave it to the mapper | The mapper doesn't get the config, and the warnings belong to the text that is open, not to a file |
| `settle` for problems of both | Show TypeScript's messages as they are | Editor and CI have to agree. It also moves problems with a store to the places that use it. |
| The input of TypeScript is a socket, or a pipe on Windows, and threads read | Look at both pipes in turns | It wakes up at once, and does nothing while nobody types |
| One check at a time for each document, and none is taken back | Cancel the old one on each key | TypeScript throws its type checker away with a check that it cancels |
| Keep the template while a script stops at a dot | Only convert the script | Without the template and its references, TypeScript builds the program again. In Immich that made a completion take 95 ms instead of 16. |
| Give a tag its end for the conversion, and take it out of the map | What `svelte2tsx` makes of `<Card ti` | There the code of the component is torn apart, so nothing can be completed while someone types a tag |
| More links in the map of positions, for editors only | One map for `tsc` as well | The code is the same as that of `svelte2tsx`, so `runes check` stays comparable. Editors also need to get from a prop to its declaration, and from `$store` to the store. |
| Put edits into Svelte's terms in the server | In the mapper | TypeScript renames `{name}` to `{name: other}`. Only what knows the template can make `name={other}` of it. |

Attributes and imports come from TypeScript. What else editors ask for is answered from our own parsers: the outline, folding, tag pairs, directives, elements and styles. That needs 1 ms in Immich's largest components, and it also works for components with Blood, and while TypeScript is starting. The names of HTML and CSS are a generated list, and so are the texts that explain them. The texts make the program 0.45 MB larger, and there is no index: finding one by going through all of them takes less than a millisecond.

**Blood code** is checked by `blood lsp`, a third program, which sees the program that comes of each component. The marks of that program lead back to the component. Three things about it are not obvious:

| Decision | Why |
|---|---|
| All components are in one package, each with a namespace of its own | One Blood for each would take 170 MB each |
| Only one program changes at a time, and one with a syntax error is emptied once the error is shown | Blood doesn't look at types while anything in the package can't be read. A dot without a name is such an error, so the others would lose their problems on almost every completion. |
| A completion after a dot asks for a method that doesn't exist | `blood lsp` has no completions, but its error says of which type the value is. `blood map std --sig` says which methods that has, so they are always those of the installed Blood. |

**Renames in Blood** are our own, because `blood lsp` has none. A use that is missed does the same damage as a wrong one, so they stay inside of the Blood code of one component, where every use is known:

| Which uses | Who knows them |
|---|---|
| Names in a component | The compiler's own walk over the code. Afterwards the component is read again: every use has to lead to the same definition as before, and the compiler has to accept it. |
| Fields, variants and methods | Blood. The definition and all that could be a use get a name that is nowhere else, and an error marks each one that is of another type. That takes one check, and one more for each round of mistakes. Without the code that turns the type into an object of JavaScript, there is also an error if the type goes there. |

At the end, Blood checks the component with its new name.

We tried four times to rename across the border between Blood and JavaScript as well. First we compared names and paths as text, then we let TypeScript find the uses, then we asked it about each use that would stay, and last we allowed only uses of a known kind. Each review found names that were lost without an error: props in objects, `...rest` in a wrapper, paths with a query, saved JSON. JavaScript can use a name in more ways than a program can list, so these names are refused now. "Find references" still crosses the border, because a list that isn't complete does no damage.

`tests/rename-random.mjs` writes projects from a model that knows what each name stands for, renames the names, compares the text with the model, and renders the pages before and after. The last is for names in texts, whose loss is no error for anybody.

A model only has the cases that somebody thought of. So with `--programs` each rename is also judged without one: another name must not change what the code does, so the WebAssembly before and after has to be the same. `tests/same-program.mjs` compares the two, function by function from the exports. Only the hashes that Blood makes of names may differ, and with them the order of functions. `runes lsp` can't do this itself, because the builds take one to several seconds and need Clang.

For the extension of VS Code we wrote a small grammar instead of taking the one of the official extension, so that Blood has its colours and nothing else has to be installed. Expressions in the template always get the colours of TypeScript, also in components with Blood, because a grammar for VS Code can't tell which language the script has.

## A formatter and a linter

**Decision: we build both**, as `runes format` and `runes lint`. The formatter aims at the output of Prettier 3.10 with version 4.2 of its plugin for Svelte, byte for byte. The linter aims at the rules of `eslint-plugin-svelte` and at rules with types in components, which none of the native tools below has. Until the linter is ready and the formatter isn't experimental any more, the docs name native tools that work today.

`prettier-plugin-svelte` and `eslint-plugin-svelte` are the two tools for Svelte that nothing here replaces. We measured both in Immich (412 components) and Windmill (2,240), and tried what exists in native code. The numbers alone speak against it, as the end of this section shows, so they are also the bar: what we build has to be better than what exists.

### How the formatter works

It is a port of Prettier's algorithm and not another layout that comes close, because only that gives the same bytes in the cases that nobody thought of.

| Package | What it has |
|---|---|
| `pkg/doc` | Prettier's document printer: groups, fills, indents, and where lines break |
| `pkg/pretty_js` | JavaScript and TypeScript, and where comments go |
| `pkg/pretty_css` | CSS, with the parsers of PostCSS that Prettier uses, because it prints what isn't quite CSS by the trees of those |
| `pkg/pretty` | The markup, after the plugin. Like the plugin it gives each expression to the printer for JavaScript as a text of its own |
| `pkg/pretty_config` | The settings of a project |

- **Our parsers read JavaScript and templates.** Prettier has three parsers for scripts, which differ in details that show. So the printer knows which of them a piece would have.
- **Expressions are parsed again, one by one.** Prettier does the same, and their positions and comments mean something else within a component. It costs little next to the layout.
- **Blood is masked** with names of the same length, as in the compiler. The text of Blood code never goes through a printer, since `'a'` and `"a"` are two things there.
- **What isn't ported is refused or stays as it is**, and [the docs list it](docs/formatting.md#what-differs-from-prettier). A plugin that could change components is an error, because output that is almost right shows up as a diff in somebody's pull request.
- **Where Prettier breaks code, we don't follow it.** The same bytes are worth less than a component that still works. [The docs list each case](docs/formatting.md#what-differs-from-prettier).
- **Every result is compared with its source.** `verify.blood` reads both, and writes them as lists of words in which layout, quotes and optional parentheses don't show. It shares the parsers with the printers, but none of their decisions, so a bug in a printer or in Prettier's algorithm ends as an error and not in somebody's code. Files that don't change skip it.

### Where the time goes

| Tool, on all components | Immich | Windmill | Parsing Svelte | The plugin | The rest |
|---|---:|---:|---:|---:|---|
| Prettier | 6.5 s | 34 s | 5% / 12% | 3% / 12% | Prettier, its parsers and printers |
| ESLint without types | 14.4 s | 102 s | 24% / 28% | 1% / 1% | TypeScript's parser, `typescript-eslint`, garbage collection |
| ESLint with Immich's own config | 718 s | | 1% | under 1% | TypeScript, with 83% |

The shares are Immich / Windmill, and "Parsing Svelte" is `svelte/compiler` for Prettier and `svelte-eslint-parser` for ESLint. The whole project, with all other files, takes Prettier 10.7 s in Immich and 56 s in Windmill, and ESLint 677 s in Immich. One file takes Prettier 0.4 to 0.5 s, ESLint 0.8 to 1.6 s without types, and 9.5 s with them. Windmill itself lints with oxlint, so there ESLint ran with a config of ours.

### Our parser in the existing plugins

It works today, and gains almost nothing.

| Tool | How | Result | Before | After |
|---|---|---|---:|---:|
| Prettier, Immich | The option `svelte5CompilerPath` | The same bytes for all 412 files | 6.3 s | 6.0 s |
| Prettier, Windmill | The same | The same bytes for all 2,240 files | 39.8 s | 38.8 s |
| ESLint, Immich | A hook for modules in Node, as there is no option | The same findings | 14.4 s | 14.4 s |

`svelte-eslint-parser` spends its time on converting the tree and on scopes, not in `svelte/compiler`.

### Formatters in native code

Each formatted the same copies with the options of the project, and we compared the bytes with those of Prettier.

| Tool | Immich | Same as Prettier | Windmill | Same as Prettier |
|---|---:|---:|---:|---:|
| Prettier 3.10.3, plugin 4.2.0 | 5.5 s | | 36.5 s | |
| oxfmt 0.85.0 | 0.14 s | 92.2% | 0.33 s | 64.0% |
| `rsvelte format` 0.14.1 | 0.06 s | 99.8% | 0.18 s | 92.1% |
| Biome 2.6.12, HTML support on | 0.26 s | 1.7% | 0.85 s | 0.6% |
| dprint 0.67.2 with its markup plugin | 0.16 s | 67.5% | 1.1 s | 40.2% |

oxfmt formats `.svelte` files without any setting. The differences we looked at were line breaks, mostly around long expressions in attributes and blocks. The repositories of SvelteKit and Skeleton format with it already. Biome and dprint also gave up on some files with an error. dprint has options of its own, so its share depends on how close we got to Prettier's.

`runes format` came later. It takes 0.06 s and 0.44 s here, with the same bytes for all files. oxfmt is faster in Windmill, and we use less memory: 10 to 24 MB, where oxfmt was measured with 82 to 101 MB.

### Linters in native code

| Tool | Immich | Windmill | In `.svelte` files |
|---|---:|---:|---|
| oxlint 1.100.0 | 0.05 s | 0.12 s | Its rules for scripts, none for Svelte |
| Biome 2.6.12 | 0.28 s | 1.6 s | Its own rules, with 32,729 warnings in Windmill |
| `rsvelte-lint` 0.12.8 | 0.57 s | 16.7 s | All rules of `eslint-plugin-svelte` |
| `rsvelte lint` 0.14.1 | 0.07 s | 0.44 s | oxlint's rules and those for Svelte, but two of the recommended ones are unknown to it |

With the recommended rules, ESLint names 1,448 places in both projects, and `rsvelte-lint` names 1,447 of them. It also reports 41 that ESLint didn't, 33 of them unused props, which ESLint only finds with types.

**Nobody has rules with types for components.** `oxlint --type-aware` ran five such rules over Immich in 0.9 s, but only in `.ts` files. In a component it says nothing about a promise that nobody waits for, and neither does `rsvelte lint`. These rules are why ESLint takes 11 minutes in Immich.

### What our own would take

**A formatter.** Our printer writes what `esrap` writes. After it, 12 of 2,652 files are what Prettier makes of them, and 52 if whitespace doesn't count. So it needs new printers for JavaScript, TypeScript, CSS and the template, and Prettier's way of breaking lines. Only the parsers could stay.

**A linter.** Of 21 open source projects, 12 use `eslint-plugin-svelte`, and 10 of those start from its recommended rules. There are 35 of them. We wrote a component for each, ESLint reported the rule in 29, and `runes check` reports 3 of those, because the types are wrong or missing: `no-not-function-handler`, `no-store-async` and `no-svelte-internal`. The others would be new. Projects also expect the rules of ESLint and `typescript-eslint` in the same run, and those are the larger part.

### For and against

| | |
|---|---|
| Gain for users | From 34 s to under 1 s for formatting, and from 102 s to under 1 s for linting. They can have both today, from others. |
| Cost | Two more programs the size of the ones above, each following a project that isn't Svelte |
| For | One tool for everything, with one parser. `rsvelte` calls itself experimental, and has one maintainer on npm. |
| Against | The formatter would be the third native one that aims at Prettier's output, and oxfmt has 34 million downloads a week. The time is better spent on what only we have. |

`runes check` already turns components into TypeScript and maps positions back, which rules with types can build on. We haven't tried whether oxlint's type-aware part could read that.

### How it was measured

Linux on x64 with 4 threads of a Xeon at 2.6 GHz, Node 22.24, December 2026, with nothing else running. Immich is at `85f70ad` and Windmill at `3dd7890`. Shares are from Node's CPU profiles. The comparisons with our parser took turns, and native tools ran three times, except that the formatters ran once. So did ESLint in the first table, and Prettier on Windmill there. The profiler was on for ESLint on Windmill and with Immich's config, which makes both a little slower. The first table has the versions that the projects install, the others the newest. "ESLint without types" has the recommended rules of ESLint, `typescript-eslint` and `eslint-plugin-svelte`.

## Where it stands

This is version 0.12.0, in December 2026.

| Part | State |
|---|---|
| The compiler, with runes and the Svelte 4 syntax | Complete for Svelte 5.63.0, without known failures. A daily job looks for new versions of Svelte |
| `runes check` | Takes the place of `svelte-check`, except for [what it leaves out](docs/type-checking.md#what-it-leaves-out) |
| `runes lsp` | Works in VS Code and Neovim, except for [what it leaves out](docs/editors.md#what-it-leaves-out) |
| `runes format` | Experimental. The same bytes as Prettier 3.10.3 with its plugin 4.2.0 for [the components that we compare](docs/formatting.md#how-close-it-is) |
| Blood components | Experimental: the limits are [in the docs](docs/blood-components.md) |
| Platforms | Linux on x64 and arm64, also Alpine, Windows on x64, Macs with Apple silicon and Intel |

What comes next, roughly in this order:

1. [The linter](#a-formatter-and-a-linter), the one tool for Svelte that nothing here replaces. It is written, and a review found repairs that damage code, which have to be right first.
2. The extension in the Visual Studio Marketplace and on Open VSX, so that nobody has to build it.
3. A formatter that isn't experimental any more.
4. [Template languages](#stage-3-template-languages).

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

[Legacy mode](#legacy-mode) came after step 6.

Each phase is ported in full before the next one starts. A phase is done when its row in [the checks](#how-we-know-its-right) passes, not when one example works.

## Risks

| Risk | Response |
|---|---|
| A Blood release breaks our code | Pin the version. Upgrade in a separate change with the full comparison run. |
| Blood compiler bugs. Its ownership checker has known gaps, and wasm32 has open bugs such as [pointer fields laid out as 8 bytes](https://github.com/anomalyco/blood/issues/654). | Pass only integers and byte slices across the boundary. Report bugs upstream with small examples; the project doesn't take outside pull requests. |
| Svelte releases often and its internals move | Pin one version, and [compare with every new one](CONTRIBUTING.md#following-a-new-svelte-release). Keep the port close to Svelte's file structure so upstream diffs map across. |
| TypeScript syntax is large | Svelte only strips types, so the compiler parses and discards them. [Checking them](#type-checking) is TypeScript's work. |
| WebAssembly turns out no faster than V8 on this workload | Measure after each step. The native command line still gains from running files in parallel. |
| Building Blood needs more memory than a small machine has | A first build peaked at 1.2 GB in one process with almost no code of ours. Measure again as the compiler grows. |

## Which runtimes work

Can the output for 5.63.0 run on an older `svelte` package? Two checks: the runtime tests of each older version, compiled by us and run on that version's runtime, and the names that our output imports from `svelte/internal`, looked up there with `tests/runtime.mjs`. Every one of these tests passes with the older version's own compiler.

| Runtime | Tests | Fail with our output | Missing functions |
|---|---:|---:|---:|
| 5.62.0 | 3,902 | 0 | 3 |
| 5.61.1 | 3,785 | 22 | 11 |
| 5.61.0 | 3,717 | 56 | 12 |
| 5.60.2 | 3,684 | 56 | 12 |
| 5.59.2 | 3,577 | 80 | 13 |

No older version is safe. 5.62.0 passes all of its tests, but `<svelte:window bind:focused>` needs a function that it doesn't have: Vite only warns, the build succeeds, and the page stays empty. With the compiler of 5.62.0, the same page works. So the peer dependency is one exact version, and passing tests are not enough to widen it.

Newer versions can't be known in advance. Of the last 23 releases, 21 changed files of the compiler and 22 changed files of the runtime.

## Decisions

| Decision | Instead of | Why |
|---|---|---|
| Compiler first | Runtime first | JavaScript components gain nothing from a WebAssembly runtime |
| Byte-identical output | Output that behaves the same | A text diff finds bugs that behaviour tests miss |
| Start from `ichor`'s parser, copied in | A new JavaScript parser | It already handles nearly all of the language, and CC0 allows it. TypeScript, Svelte, CSS, analysis and output are all new work. |
| Copy it in | A Git dependency | It is new, changes quickly and needs TypeScript added throughout |
| Runes first, then legacy mode | Both at once | Legacy syntax appeared in 1 of 400 sampled components of apps, but the libraries that apps use still have it |
| Compile the old syntax directly | Rewrite it to runes first | [Rewriting changes what components do](#why-not-rewrite-to-runes), and can't give the same bytes |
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

**The linker must be as new as Clang.** WebAssembly release builds always use link-time optimisation, and an older `wasm-ld` can't read newer Clang's output. `tools/build-wasm.sh` always uses the pair of one pinned [wasi-sdk](https://github.com/WebAssembly/wasi-sdk), so the versions on the machine don't matter.

The `build` and `test` scripts in `npm/package.json` need Blood on the PATH.

## Licences

Svelte is MIT and this is a port of its compiler, so its notice ships with ours. `ichor` is CC0. Blood is MIT.
