# Questions

## Why does this exist?

To make builds of Svelte apps faster, and to find out whether Blood is ready for a program of this size. The compiler is about 50,000 lines of Blood. It also makes [components with `<script lang="blood">`](blood-components.md) possible, which are experimental.

## Is Blood ready for that?

Mostly. It compiled a port of this size, the result is fast, and its standard library had much of what a compiler needs. These were the problems with version 0.0.19:

- **Closures can't be stored** in a variable or a field. Parts of Svelte's compiler that do this have another shape here.
- **`blood check` lets some errors pass** that the build then finds, such as a recursive call inside a closure.
- **WebAssembly has bugs.** Builds with `--dev` make modules that aren't valid, and [structs with pointers have the wrong layout](https://github.com/anomalyco/blood/issues/654) for calls from JavaScript. We only pass numbers and bytes.
- **After a crash, memory can't be trusted.** The npm package throws that copy of the compiler away and starts a new one.

## Is compiling the slow part of a build?

It can be most of it. In [our benchmark](benchmarks.md), Svelte's compiler takes 3.5 of the 4.5 seconds that Vite needs for 695 components. With Blood Runes the same build takes 2.3 seconds. That app is nothing but component libraries, so in yours the share is smaller.

An app with 30 components compiles in a fraction of a second either way. Type checking with `svelte-check` is a separate program, and gets no faster.

## How can code written by AI be trusted?

Claude, Anthropic's coding agent, wrote this code, directed by a person. Only the JavaScript parser started as a copy, from [ichor](https://github.com/terror/ichor). It took days, not years. You don't have to trust the author, because the right answer is known for every input: it is whatever Svelte's compiler gives.

For every pull request, both compilers run over the same files and the results are compared as text. That covers thousands of components from Svelte's tests with random options, broken copies of them, and components of published libraries. Then Svelte's own tests run the compiled code. [How it is checked](checks.md) has the list.

These checks can't find a difference in code that nobody has tried. You can compare the two on your own app before you switch: build it with each, and compare the output folders.

## Why not one of the ports in Rust?

They may suit you better:

- [rusvelte](https://github.com/nihilist-narwhal/rusvelte) also has a faster `svelte-check`. Its compiler follows an older version of Svelte 5, and hands over to Svelte's own when it can't do something.
- [rsvelte](https://github.com/baseballyama/rsvelte) also formats, lints and checks types.

Blood Runes is only a compiler. It has all functions of `svelte/compiler`, in one WebAssembly file for every platform.

This is how long each takes for the 1,213 components of [our benchmark](benchmarks.md), one after the other, as in a Vite build:

| | Seconds |
|---|---:|
| Svelte 5.63.0 | 4.0 |
| rsvelte 0.3.19 | 1.3 |
| rusvelte 0.1.2 | 1.2 |
| Blood Runes | 0.9 |

These are medians of five runs in December 2026, with the native npm packages of the two. rsvelte can also compile many files at once on all threads, which this doesn't measure. `node bench/others/run.mjs` measures it again.

## Is it safe to run a compiler made with a pre-alpha language?

Blood is pre-alpha, and says that its memory checks have [known gaps](https://github.com/anomalyco/blood/blob/HEAD/.github/SECURITY.md). The npm package is therefore WebAssembly without any imports. It can't open files or use the network. It gets text and returns text. A memory bug could still make it write wrong code, which would end up in your app. The comparisons with Svelte's compiler are there to find that.

Two things don't have this protection, and you only get them if you ask: the [`runes` command](command.md) is a native program, and the plugin for [Blood components](blood-components.md) runs Blood and Clang on your machine.

## What happens when Svelte releases a new version?

Blood Runes has to follow, because the generated code calls private functions of the `svelte` package that change between versions. Install the exact version that [getting started](getting-started.md) names. Svelte had 23 releases between late June and late December 2026, so there will be times when we are behind. A daily check compares our output with each new version and opens [an issue](https://github.com/aewing/blood-runes/issues) with the result.

If you need a newer Svelte before we have caught up, take the `compiler` option out of your Vite config. Nothing else in your app depends on Blood Runes. Do that right away when a release of Svelte fixes a security problem, and don't wait for us.

## Does it work for real apps?

We built two large ones without Svelte's compiler:

- **[GitButler](https://github.com/gitbutlerapp/gitbutler)**, for desktop and web. All 2,793 files of the two builds are the same as with Svelte's compiler, and the 535 unit tests of the desktop app pass. It first had to move from Svelte 5.54.0 to 5.63.0 and rename one variable, which Svelte's own compiler asks for too. It is still on Vite 6, where our Vite option doesn't exist, so a script put Blood Runes in place of `svelte/compiler`.
- **[svelte.dev](https://github.com/sveltejs/svelte.dev)**. It builds after an update of `@sveltejs/vite-plugin-svelte`. Two builds of it are never the same, so we ran each of the 263 compiler calls of a build with both compilers instead. All results were the same.

These were tests of ours. Neither project uses Blood Runes, and we know of no app that runs with it in production.

## Will my component library work?

It should, whether its components use runes or the older syntax with `export let` and `$:`. We compared 191,944 components from 3,225 npm packages, from Lucide to Svelte Flow. The code, styles, source maps, warnings and errors were the same for every one. Nearly half of them, 91,062, are in the older syntax. Folders with hundreds of icons count with about 25 each.

You can repeat this in about 10 minutes. [CONTRIBUTING.md](https://github.com/aewing/blood-runes/blob/HEAD/CONTRIBUTING.md) has the commands.

Eight libraries with the older syntax are part of the checks for every change, and they give the same result too: `carbon-components-svelte`, `cmdk-sv`, `lucide-svelte`, `svelte-french-toast`, `svelte-motion`, `svelte-ux`, `sveltekit-superforms` and `vaul-svelte`.

## Who maintains this?

[VIBES DEV LLC](https://vibes.dev) does. If that ever stops, your app isn't stuck: it can go back to Svelte's compiler by removing one option.

## Is this an official Svelte project?

No. Neither the Svelte team nor the Blood team is involved. Please report problems with it [here](https://github.com/aewing/blood-runes/issues), not to them.
