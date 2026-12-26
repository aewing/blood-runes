# Type checking

`runes check` finds what `svelte-check` finds: type errors in scripts and templates, errors and warnings of the compiler, and unused styles. It prints them in the same format, so it can take its place in your scripts and on CI.

It checks [Windmill](https://github.com/windmill-labs/windmill), an app with 2,239 components, in under 4 seconds. `svelte-check` needs almost three minutes.

## Set it up

Your project needs Svelte 5, in any version. Install the checker, and a TypeScript that is a native program:

```bash
npm install --save-dev "@blood-runes/cli" tsrs
```

[`tsrs`](https://github.com/oxc-project/tsrs) is a port of TypeScript 7 to Rust, and the fastest. It can stay next to the TypeScript that you have. `typescript` 7.1 works too, also under the name `@typescript/native`, and then you don't need `tsrs`. Take it on a Linux with glibc 2.28, such as RHEL 8, where `tsrs` doesn't start.

Then run it in the folder of your `tsconfig.json`. There is nothing to configure:

```bash
npx runes check
```

In the scripts of your `package.json`, `runes check` is enough. Without npm, [download the program](command.md#download-it).

With SvelteKit, run `svelte-kit sync` first, as you do for `svelte-check`.

## How fast it is

Seconds for a whole check, with nothing cached, on a virtual machine with 4 threads of an Intel Xeon at 2.6 GHz. These are medians, measured in December 2026:

| Checker | [Immich](https://github.com/immich-app/immich), 412 components | Windmill, 2,239 components |
|---|---:|---:|
| `svelte-check` 4.8.2 | 21.8 | 168 |
| `svelte-check --tsgo`, TypeScript 7.1 | 9.8 | 71 |
| `svelte-check --tsgo`, `tsrs` | 7.5 | 67 |
| `svelte-check-native` 2.2.1, TypeScript 7.1 | 4.9 | 11.0 |
| `svelte-check-native` 2.2.1, `tsrs` | 2.5 | 6.3 |
| **`runes check`**, TypeScript 7.1 | 1.5 | 6.9 |
| **`runes check`**, `tsrs` | 0.8 | 3.6 |

For Immich, every line of its output is the same as from `svelte-check --tsgo`. For Windmill these differ:

- 47 warnings have newer wording, because they come from Svelte 5.63.0 and the app has 5.57.0.
- 7 warnings about `@apply` are missing. See [below](#what-it-leaves-out).
- A few errors are missing on purpose, 5 in the last comparison. They are about names that nobody wrote, and come and go with the order in which TypeScript's threads work.

## Check while you edit

```bash
npx runes check --watch
```

This stays open and checks again after each change, also when you change a config. Press Ctrl+C to end it. Seconds from saving a component whose props changed to the result:

| Checker | Immich | Windmill |
|---|---:|---:|
| `svelte-check --tsgo --watch` | 4.4 | 25.0 |
| **`runes check --watch`**, `tsrs` | 0.6 | 3.5 |

These are medians. Changes that other components don't see take less, down to 2 seconds in Windmill. `svelte-check-native` can't watch.

## Check again

```bash
npx runes check --incremental
```

This keeps what it found out in `node_modules/.runes`, so the next check only looks at what a change can reach. Seconds with `tsrs`:

| Check | Immich | Windmill |
|---|---:|---:|
| Without `--incremental` | 0.8 | 3.6 |
| Nothing changed | 0.5 | 1.7 |
| One file changed | 0.6 | 3.2 |

These are medians. How much a change takes depends on how many files use the one that changed. The result is always the one of a new check: after an update of TypeScript, Svelte or this program, or a change of a config, it starts from scratch. `--watch` is faster still, and doesn't need this.

## Check components only

```bash
npx runes check --no-tsconfig --ignore "dist,**/generated"
```

This checks every component in the folder, whether a tsconfig includes it or not, and reports nothing about other files. A component gets the options of the nearest tsconfig if it belongs to that one, and default options otherwise.

`--ignore` takes the start of a path, or with `**` in front any part of it. `svelte-check` has both options, but only with TypeScript 5 or 6, so a few type errors can differ between versions of TypeScript.

## Options

| Option | What it does |
|---|---|
| `--workspace DIR` | The folder of the project, instead of the current one |
| `--tsconfig FILE` | The tsconfig or jsconfig, instead of the nearest one |
| `--no-tsconfig` | Check [every component in the folder](#check-components-only), and nothing else |
| `--ignore LIST` | Files and folders to leave out with `--no-tsconfig` |
| `--config FILE` | The Svelte or Vite config, if it isn't in its usual place |
| `--output FORMAT` | `human-verbose`, `human`, `machine` or `machine-verbose` |
| `--threshold LEVEL` | `error` leaves warnings out |
| `--fail-on-warnings` | Fail if there are warnings |
| `--compiler-warnings LIST` | Warnings to leave out or to treat as errors, such as `css_unused_selector:ignore,a11y_autofocus:error` |
| `--diagnostic-sources LIST` | What to check: `js`, `svelte` or both |
| `--typescript PACKAGE` | Which TypeScript to use, if there are several |
| `--color`, `--no-color` | Use colors or don't, whatever the output goes to |
| `--watch` | Stay, and check again after each change |
| `--incremental` | Keep what was found out for [the next check](#check-again) |
| `--preserveWatchOutput` | Don't clear the screen between checks |
| `--timings` | Show where the time goes |

It exits with 0 if there are no errors, 1 if there are some, and 2 if the arguments are wrong.

## Components with Blood

Other checkers report [a script in Blood](blood-components.md) as broken JavaScript. This one knows the types of its props. A parent gets an error for a wrong or missing prop, for `bind:` on a prop that isn't bindable, and for wrong use of a callback's or a snippet's parameters.

Inside the Blood component it finds what the compiler finds. Types in the Blood code itself are checked when it is built, and in [your editor](editors.md#components-with-blood) while you type.

## What it leaves out

- **Unsaved changes.** For those there is [a server for your editor](editors.md).
- **The CSS checks of editors**, such as unknown properties and at-rules. Your editor still shows them. Unused selectors and errors in the CSS are reported.
- **Your preprocessors.** It never runs them. It understands TypeScript, leaves the content of Sass, Less and similar styles alone, and knows `<style global>` and Melt UI's `use:melt`. It skips the markup of Pug.
- **Configs that need to run.** It reads `svelte.config.js` and the Vite config without running them. If a `warningFilter` does more than compare codes, it says so and leaves the filter out.
- **Newer warnings than your Svelte has.** It leaves them out, so an older project doesn't get deprecations early.

## How it works

TypeScript 7.1 can ask another program to turn a file into TypeScript. `runes check` starts TypeScript with itself as that program, and converts components on every CPU thread while TypeScript reads the rest. At the same time it compiles all components for their warnings. No JavaScript runs at any point.

With `--watch`, TypeScript stays and only checks again what a change can reach, and only the components that changed are compiled.

[Every pull request](https://github.com/aewing/blood-runes/blob/master/tests/check.mjs) compares the output with that of `svelte-check`, on projects made to have as many kinds of problems as possible, in each format and with both TypeScripts. [Another test](https://github.com/aewing/blood-runes/blob/master/tests/watch.mjs) changes projects under `--watch`, and compares each result with a new check.
