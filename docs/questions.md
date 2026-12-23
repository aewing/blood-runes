# Questions

Whether it is worth using, whether you can trust it, and who is behind it. If your question isn't here, [ask it on GitHub](https://github.com/aewing/blood-runes/issues).

## Why does this exist?

For two reasons: to make Svelte apps build faster, and to find out whether Blood is ready for a program of this size. The compiler is about 50,000 lines of Blood. As a bonus, it lets you write [components with a script in Blood](blood-components.md), which is still experimental.

## Will it make my build faster?

That depends on how many components you have. In [our benchmark](benchmarks.md), a build with 695 components takes 4.5 seconds, and Svelte's compiler accounts for 3.5 of them. Blood Runes brings the build down to 2.3 seconds. That app is nothing but component libraries, so expect a smaller gain in yours.

With 30 components you won't notice, because either compiler takes a fraction of a second. Type checking won't change either: `svelte-check` is a separate program.

## Does it work for real apps?

We built two large ones without Svelte's compiler:

- **[GitButler](https://github.com/gitbutlerapp/gitbutler)**, the desktop and the web version. All 2,793 files of the two builds are identical to those from Svelte's compiler, and the desktop app's 535 unit tests pass. We first had to update Svelte and rename one variable, which the newer Svelte requires with either compiler. The app also uses Vite 6, which is too old for our Vite option, so a script swapped the compiler instead.
- **[svelte.dev](https://github.com/sveltejs/svelte.dev)**, which builds after an update of `@sveltejs/vite-plugin-svelte`. Its output changes from build to build, even with the same compiler, so there was no point in comparing files. Instead, we ran all 263 compiler calls of one build through both compilers. Every result was identical.

These were our own tests. Neither project uses Blood Runes, and we don't know of any app that uses it in production.

## Will my component library work?

It should. We compiled 191,944 components from 3,225 npm packages with both compilers, from Lucide to Svelte Flow. The code, styles, source maps, warnings and errors were identical for every one. Nearly half of them, 91,062, use the Svelte 4 syntax. Icon packages have hundreds of components that are almost the same, so we took about 25 from each large folder.

You can repeat this in about 10 minutes with the commands in [CONTRIBUTING.md](https://github.com/aewing/blood-runes/blob/HEAD/CONTRIBUTING.md).

Every pull request also tests eight libraries that use the Svelte 4 syntax: `carbon-components-svelte`, `cmdk-sv`, `lucide-svelte`, `svelte-french-toast`, `svelte-motion`, `svelte-ux`, `sveltekit-superforms` and `vaul-svelte`.

## How can code written by AI be trusted?

Claude, Anthropic's coding agent, wrote this compiler in a matter of days, directed by a person. The one exception is the JavaScript parser, which began as a copy of [ichor](https://github.com/terror/ichor).

You don't have to trust the author, because you can check the work. Svelte's compiler gives the right answer for any component, so for every pull request we run both compilers on thousands of files and compare the results as text. Then Svelte's own tests run the code that ours generated. [How it is tested](checks.md) lists everything we compare.

What tests can't do is find a difference in code that nobody has tried. Before you switch, build your app with each compiler and compare the output folders.

## Why not one of the ports in Rust?

One of them may suit you better, because both do more than compile:

- [rusvelte](https://github.com/nihilist-narwhal/rusvelte) includes a faster `svelte-check`. Its compiler follows an older version of Svelte 5, and calls Svelte's own compiler for anything it can't handle.
- [rsvelte](https://github.com/baseballyama/rsvelte) also formats, lints and checks types.

Blood Runes is only a compiler. It has every function of `svelte/compiler`, and one WebAssembly file that works on every platform.

It was also the fastest of the three when we compiled the 1,213 components of [our benchmark](benchmarks.md) one after the other, as a Vite build does:

| Compiler | Seconds |
|---|---:|
| Svelte 5.63.0 | 4.0 |
| rsvelte 0.3.19 | 1.3 |
| rusvelte 0.1.2 | 1.2 |
| Blood Runes | 0.9 |

These are medians of five runs in December 2026, using the native npm packages of the two Rust ports. rsvelte can also compile many files at once on all threads, which this doesn't measure. To repeat the test, run `node bench/others/run.mjs`.

## Is it safe to run a compiler made with a pre-alpha language?

Blood's authors say that its memory checks have [known gaps](https://github.com/anomalyco/blood/blob/HEAD/.github/SECURITY.md). That is why the npm package is WebAssembly with no imports: it can't open files or use the network. Text goes in, and text comes out.

A memory bug could still make it generate wrong code, which would end up in your app. Comparing its output with Svelte's is how we look for that.

Two optional parts run outside this sandbox. The [`runes` command](command.md) is a native program, and the plugin for [Blood components](blood-components.md) runs Blood and Clang on your machine.

## Is Blood ready for a program like this?

Mostly. It handled a port of this size, the result is fast, and its standard library already had much of what a compiler needs. We ran into these problems with version 0.0.19:

- **You can't store a closure** in a variable or a field. Where Svelte's compiler does that, ours is structured differently.
- **`blood check` misses some errors** that the build then reports, such as a recursive call inside a closure.
- **WebAssembly support has bugs.** Builds with `--dev` give invalid modules, and [structs with pointers have the wrong layout](https://github.com/anomalyco/blood/issues/654) when JavaScript calls them. We only pass numbers and bytes.
- **Memory can't be trusted after a crash.** The npm package discards that copy of the compiler and starts a new one.

## What happens when Svelte releases a new version?

We have to catch up before you can use it. Compiled components call private functions of the `svelte` package, and those change between versions, so stay on the exact version that [Getting started](getting-started.md) names.

Svelte had 23 releases between late June and late December 2026, so we will sometimes be behind. Every day, a check compares our output with the newest version and [opens an issue](https://github.com/aewing/blood-runes/issues) with the result.

If you can't wait, remove the `compiler` option from your Vite config and update Svelte. Do that right away when a Svelte release fixes a security problem.

## Who maintains this?

[VIBES DEV LLC](https://vibes.dev). If that ever stops, you aren't stuck: remove one option, and your app is back on Svelte's compiler.

## Is this an official Svelte project?

No. Neither the Svelte team nor the Blood team is involved, so please [report problems to us](https://github.com/aewing/blood-runes/issues) and not to them.
