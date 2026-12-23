# Questions

## Why does this exist?

To make builds of Svelte apps faster, and to find out whether Blood is ready for a program of this size. The compiler is about 45,000 lines of Blood. It is also the first step towards components with `<script lang="blood">`, which need a compiler that can read both languages.

## Is compiling the slow part of a build?

It can be about half of it. In [our benchmark](benchmarks.md), Svelte's compiler takes 2.6 of the 4.9 seconds that Vite needs for 695 components. With Blood Runes the same build takes 2.2 seconds.

An app with 30 components compiles in a fraction of a second either way. Type checking with `svelte-check` is a separate program, and gets no faster.

## How can code written by AI be trusted?

Claude, Anthropic's coding agent, wrote this code, directed by a person. Only the JavaScript parser started as a copy, from [ichor](https://github.com/terror/ichor). You don't have to trust either of them, because the right answer is known for every input: it is whatever Svelte's compiler gives.

For every pull request, both compilers run over the same files and the results are compared as text. That covers thousands of components from Svelte's tests with random options, broken copies of them, and components of published libraries. Then Svelte's own tests run the compiled code. [How it is checked](checks.md) has the list.

These checks can't find a difference in code that nobody has tried. You can compare the two on your own app before you switch: build it with each, with `runes: true` in the compiler options, and compare the output folders.

## Why not one of the ports in Rust?

They may suit you better:

- [rusvelte](https://github.com/nihilist-narwhal/rusvelte) also compiles legacy mode, and has a faster `svelte-check`.
- [rsvelte](https://github.com/baseballyama/rsvelte) also formats, lints and checks types.

Blood Runes does less. It has the same functions as `svelte/compiler`, in one WebAssembly file for every platform, so there is no separate binary for each system.

## Is it safe to run a compiler made with a pre-alpha language?

Blood is pre-alpha, and says that its memory checks have [known gaps](https://github.com/anomalyco/blood/blob/HEAD/.github/SECURITY.md). The npm package is therefore WebAssembly without any imports. It can't open files or use the network. It gets text and returns text, and the worst that a memory bug can do is give a wrong result or stop with an error.

The [`runes` command](command.md) is a native program and doesn't have that protection.

## What happens when Svelte releases a new version?

Blood Runes has to follow, because the generated code calls private functions of the `svelte` package that change between versions. Install the exact version that [getting started](getting-started.md) names. Svelte had 23 releases between late June and late December 2026, so there will be times when we are behind. A daily check compares our output with each new version and opens [an issue](https://github.com/aewing/blood-runes/issues) with the result.

If you need a newer Svelte before we have caught up, take the `compiler` option out of your Vite config. Nothing else in your app depends on Blood Runes.

## Will my component library work?

It will if its components use runes. We compared 133,000 different components from 3,200 npm packages, from Lucide to Svelte Flow. With both compilers in runes mode, the code, styles, source maps and warnings were the same for every one. About a quarter of them, most in the older syntax, don't compile in runes mode, and those gave the same errors.

We also built two open source apps with it, the desktop and web apps of [GitButler](https://github.com/gitbutlerapp/gitbutler) and [svelte.dev](https://github.com/sveltejs/svelte.dev). Everything in runes mode came out the same as with Svelte's compiler. But each app has a dependency that needs legacy mode, so neither can switch yet.

Libraries in the older syntax don't work. Among those are `carbon-components-svelte`, `svelte-ux`, `svelte-motion`, `svelte-french-toast` and `lucide-svelte`, which `@lucide/svelte` replaces. [Legacy mode](https://github.com/aewing/blood-runes/blob/master/DESIGN.md#legacy-mode) is planned.

To check a library before you switch, look for `export let` in its `.svelte` files:

```bash
grep -rlE --include='*.svelte' 'export let|^\s*\$:' node_modules
```

## Is this an official Svelte project?

No. Neither the Svelte team nor the Blood team is involved. Please report problems with it [here](https://github.com/aewing/blood-runes/issues), not to them.
