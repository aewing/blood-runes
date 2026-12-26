# How it is tested

A port has an advantage over a new program: for every input, the right answer is already known. Our tests give the same file to Svelte's compiler and to ours, then compare the results as text. A single different character fails the test, whether it is in the code, a source map, the CSS, a warning or the position of an error.

All of the checks below run on GitHub for every pull request.

| Check | What it compares |
|---|---|
| Compiler stages | Parsing, scopes, analysis, printing and CSS, each on its own, with Svelte's source files |
| Whole components | Every component from Svelte's tests, with randomly chosen options |
| Broken components | The same files with pieces removed, repeated or replaced. The errors have to match too |
| Svelte's own tests | Svelte's test suites, in simulated and real browsers, using our compiler instead of Svelte's |
| Published libraries | Components from more than 70 npm packages, such as `bits-ui`, `layerchart` and `flowbite-svelte`. Eight of them use the Svelte 4 syntax |
| A whole app | A SvelteKit app: every file of its build, every module from its dev server, and what the browser shows while a component is edited and broken |
| Blood components | Built with Vite, then run in a browser and on a server. One is compared with its JavaScript twin after every click, and broken ones have to give an error instead of a crash |
| The `runes` command | Whole folders, file by file |
| Type checking | Every line that `runes check` and `svelte-check` print for the same projects |
| Components as TypeScript | What the type checker makes of each component from Svelte's tests, next to the result of `svelte2tsx` |
| The language server | Its problems with a new `runes check` after each change, and its answers with those of Svelte's language server. It also gets every text that is there while someone types a component, and nothing may stop. VS Code and Neovim run it too |
| Windows | Type checking, the language server, Blood components, and a SvelteKit app |

[The known differences](differences.md) are the only ones the tests accept. They recognise each kind by name and print how often it came up.

## Tests on more code

Some comparisons are too large to run for every change. The biggest covers 191,944 components from 3,225 npm packages, and found no differences. We have also built two large apps, GitButler and svelte.dev. [Does it work for real apps?](questions.md#does-it-work-for-real-apps) has the details.

## Check your own app

Tests cover the code that they run. To cover yours, build your app with each compiler and compare the two output folders. They should be identical.

[CONTRIBUTING.md](https://github.com/aewing/blood-runes/blob/master/CONTRIBUTING.md) explains how to run the tests yourself. Only the tests use Svelte's compiler. The package never does.
