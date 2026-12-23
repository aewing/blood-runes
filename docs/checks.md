# How it is checked

A port has one advantage over a new program: the right answer is always known. The tests give the same file to Svelte's compiler and to this one, and compare the results as text. One different character in the code, a source map, the CSS, a warning or the position of an error is a failure.

Only the tests use Svelte's compiler. The package doesn't contain it.

| Check | What it compares |
|---|---|
| Every part by itself | Trees, scopes, analysis, printing and CSS, on Svelte's own files |
| Whole results | Every component of Svelte's tests, with options picked at random |
| Broken files | The same components with pieces taken out, doubled or replaced. Errors have to be the same too |
| Svelte's own tests | Svelte's suites, in simulated and real browsers, with this compiler in place of Svelte's |
| Published libraries | Components from more than 70 npm packages, such as `bits-ui`, `layerchart` and `flowbite-svelte`. Eight of them are libraries in the syntax of Svelte 4 |
| A whole app | A SvelteKit app: every file of its build, every module of its dev server, and what a browser shows while a component is edited and broken |
| Blood components | They are built by Vite and run in a browser and on a server. One is compared with the same component in JavaScript after every click. Broken ones have to give an error, never a crash |
| The command | Whole folders, compared file by file |

All of these run on GitHub for every pull request, and so does the build of this site.

A few differences are on purpose, and [they are listed](differences.md). The comparison knows each of them by name and counts it, so nothing else can hide behind them.

To run the checks yourself, see [CONTRIBUTING.md](https://github.com/aewing/blood-runes/blob/master/CONTRIBUTING.md).
