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
| Blood's compiler, standard library and `wasm32-unknown-unknown` target are public. The latest release is 0.0.19, with a Linux arm64 build. | We can start now. |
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
| `runes.blood` | Lowers a component with Blood to an ordinary one and a program |
| `runes.bridge` | The format of values between a program and JavaScript. It is built into programs, not into the compiler. |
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

So the snapshot was chosen. The numbers from generated code are in [the docs](docs/blood-components.md#should-you-use-it): 13 to 25 KB with gzip, and lists close to `$state.raw`.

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
| No toolchain? | The build stops with an error that says what is missing. There is no fallback. | Any other result would be a component that doesn't work. |
| One module per component, or one for the app? | One per component | It keeps code splitting and quick rebuilds. It repeats about 13 KB of Blood's runtime (gzip) in each. |
| Which build? | Always `--release`, for size (`--opt z`) unless the plugin is told otherwise | `--dev` makes invalid WebAssembly in Blood 0.0.19. |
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

Legacy mode is considered only after the Svelte 5 compiler is at full parity. If it is added, it gets its own design, not a copy of how the official compiler does it. Open questions for that design: whether old syntax is compiled directly or first rewritten to runes, and how much of the old runtime behaviour has to be kept for components inside npm packages.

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
