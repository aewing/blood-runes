# Questions

What it speeds up, what it works with, and who is behind it. If your question isn't here, [ask it on GitHub](https://github.com/aewing/blood-runes/issues).

## Why does this exist?

To make Svelte apps build faster. A compiler is a good match for Blood: it works on plain text and trees, and Blood compiles that to tight native code and WebAssembly. The result is about 50,000 lines of Blood. It also lets you write [components with a script in Blood](blood-components.md).

## Will it make my build faster?

That depends on how many components you have. In [our benchmark](benchmarks.md), a build with 695 components takes 4.5 seconds, and Svelte's compiler accounts for 3.5 of them. Blood Runes brings the build down to 2.3 seconds. The more of your build is components, the closer you get to that. A small app with 30 components already compiles in a fraction of a second, so there is little left to gain.

Type checking gets faster as well, with [a command of its own](type-checking.md). It takes under 4 seconds for an app with 2,239 components, where `svelte-check` takes almost three minutes.

## Does it work for real apps?

We built two large ones without Svelte's compiler:

- **[GitButler](https://github.com/gitbutlerapp/gitbutler)**, the desktop and the web version. All 2,793 files of the two builds are identical to those from Svelte's compiler, and the desktop app's 535 unit tests pass. We first had to update Svelte and rename one variable, which the newer Svelte requires with either compiler. The app also uses Vite 6, which is too old for our Vite option, so a script swapped the compiler instead.
- **[svelte.dev](https://github.com/sveltejs/svelte.dev)**, which builds after an update of `@sveltejs/vite-plugin-svelte`. Its output changes from build to build, even with the same compiler, so there was no point in comparing files. Instead, we ran all 263 compiler calls of one build through both compilers. Every result was identical.

These are our own tests. Neither project is affiliated with Blood Runes or uses it.

## Will my component library work?

It should. We compiled 191,944 components from 3,225 npm packages with both compilers, from Lucide to Svelte Flow. The code, styles, source maps, warnings and errors were identical for every one. Nearly half of them, 91,062, use the Svelte 4 syntax. Icon packages have hundreds of components that are almost the same, so we took about 25 from each large folder.

You can repeat this in about 10 minutes with the commands in [CONTRIBUTING.md](https://github.com/aewing/blood-runes/blob/HEAD/CONTRIBUTING.md).

Every pull request also tests eight libraries that use the Svelte 4 syntax: `carbon-components-svelte`, `cmdk-sv`, `lucide-svelte`, `svelte-french-toast`, `svelte-motion`, `svelte-ux`, `sveltekit-superforms` and `vaul-svelte`.

## How do I know that the output is right?

You can check it. Svelte's compiler gives the right answer for any component, so for every pull request we run both compilers on thousands of files and compare the results as text. Then Svelte's own tests run the code that ours generated. [How it is tested](checks.md) lists everything we compare.

To see it for your own app, build it with each compiler and compare the output folders.

## Why not one of the ports in Rust?

One of them may suit you better:

- [rusvelte](https://github.com/nihilist-narwhal/rusvelte) includes a type checker. Its compiler follows an older version of Svelte 5, and calls Svelte's own compiler for anything it can't handle.
- [rsvelte](https://github.com/baseballyama/rsvelte) also formats, lints and checks types.

Blood Runes compiles, and [checks types](type-checking.md) with a native command. Its compiler has every function of `svelte/compiler`, and one WebAssembly file that works on every platform.

It was also the fastest of the three, just ahead of rusvelte, when we compiled the 1,213 components of [our benchmark](benchmarks.md) one after the other, as a Vite build does:

| Compiler | Seconds |
|---|---:|
| Svelte 5.63.0 | 2.91 |
| rsvelte 0.3.19 | 1.06 |
| rusvelte 0.1.2 | 0.77 |
| Blood Runes | 0.71 |

These are medians of seven runs in December 2026, on a faster machine than the one of the [benchmarks](benchmarks.md), using the native npm packages of the two Rust ports. rsvelte can also compile many files at once on all threads, which this doesn't measure. To repeat the test, run `node bench/others/run.mjs`.

## Is it safe to run?

The npm package is WebAssembly with no imports, so it can't open files or use the network. Text goes in, and text comes out. That holds even if there is a memory bug in the program, which matters because Blood is young and its memory checks have [known gaps](https://github.com/anomalyco/blood/blob/HEAD/.github/SECURITY.md).

Two optional parts run outside this sandbox. The [`runes` command](command.md) is a native program, and the plugin for [Blood components](blood-components.md) runs Blood and Clang on your machine.

## What happens when Svelte releases a new version?

We follow it with a new version of Blood Runes. Every day, a check compares our output with the newest Svelte and [opens an issue](https://github.com/aewing/blood-runes/issues) with the result.

Compiled components call private functions of the `svelte` package, so stay on the exact version that [Getting started](getting-started.md) names. If you need a newer Svelte before we support it, for a security fix for example, remove the `compiler` option and update. You can add it back later.

## Who maintains this?

[VIBES DEV LLC](https://vibes.dev). And you are never tied to it: remove one option, and your app is back on Svelte's compiler.

## Is this an official Svelte project?

No. Neither the Svelte team nor the Blood team is involved, so please [report problems to us](https://github.com/aewing/blood-runes/issues) and not to them.
