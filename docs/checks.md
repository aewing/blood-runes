# How it is checked

Svelte's own compiler decides what is right. The tests run both compilers over the same files and compare the results as text: code, source maps, CSS, warnings, errors and their positions. Svelte's compiler is only used by the tests. It is not part of the package, and there is no fallback to it.

| Check | What it compares |
|---|---|
| Every part by itself | Trees, scopes, analysis, printing and CSS, on Svelte's own files |
| Whole results | Every component of Svelte's tests, with options picked at random |
| Broken files | The same components with pieces taken out, doubled or replaced. Errors have to be the same too |
| Svelte's own tests | Svelte's suites, in simulated and real browsers, with this compiler for everything in runes mode. Many of those tests are about legacy mode, and Svelte's compiler still does those |
| Published libraries | Components from npm, such as those of `bits-ui`, `layerchart` and `flowbite-svelte` |
| The command | Whole folders, compared file by file |

All of these run on GitHub for every pull request, and so does the build of this site.

A few differences are on purpose, and [they are listed](differences.md). The comparison knows each of them by name and counts it, so nothing else can hide behind them.

To run the checks yourself, see [CONTRIBUTING.md](https://github.com/aewing/blood-runes/blob/master/CONTRIBUTING.md).
