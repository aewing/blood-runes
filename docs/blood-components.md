# Blood components

You can write the script of a Svelte component in [Blood](https://github.com/anomalyco/blood) instead of JavaScript. Blood is a typed language that compiles to WebAssembly. The template and styles stay the same, and the component works alongside your JavaScript and TypeScript ones.

Both sides are still moving, so pin the versions of Blood and Blood Runes that you use.

The three examples below run live on this page, compiled by Blood Runes from the source shown with them.

## A counter

[Counter.svelte](examples/Counter.svelte)

`$state` and `$derived` work as you know them. The difference is that they have types: `i64` is a whole number.

## A list that you can edit

[Groceries.svelte](examples/Groceries.svelte)

`bind:value={item.name}` and `item.count += 1` change the item inside the list. The animation is Svelte's own `flip`, imported from JavaScript, and `struct Flip` holds its options.

## A computation over many numbers

[Numbers.svelte](examples/Numbers.svelte)

When you move a slider, Blood generates up to a million numbers, sorts them and counts them for the chart. JavaScript only receives the 40 bars and three results.

## When to use it

Use it when a component does heavy computation on numbers, texts or lists, or when you simply want to write Blood. For a button or a form, JavaScript is faster and the smaller download.

### Speed

We wrote six components twice, in JavaScript and in Blood. Three of them suit Blood, one doesn't care, and two suit JavaScript.

[The six matches, as numbers](../bench/blood.json)

- **Blood is faster when it can keep working.** It sorts 200,000 numbers at 4.2 times the speed of JavaScript, and searches 20,000 words with typos at 3.9 times. Finding a route on a map is closer, at 1.2 times.
- **Lists are about even.** Most of that time is the browser's work on the page.
- **Many small components are slower.** Creating 500 switches takes 8.1 ms instead of 3.7 ms, because each one crosses between JavaScript and WebAssembly several times. A single click on a counter takes about 0.01 ms in both.
- **Big props are the worst case.** Values are copied when they cross, so 10,000 objects take 4.1 ms to arrive. JavaScript reads them where they are, in 0.02 ms. Create or load the data inside the component if you can, or pass only the fields that it needs.

The JavaScript versions are written to be fast: they use typed arrays, and `$state.raw` for the list. Each time covers everything from the event until the page has changed, before the browser draws it. To repeat the measurement, run `node bench.js` in `tests/blood`.

### Size

This is what the browser downloads for one component, in kB with gzip and without Svelte's runtime:

| Component | In JavaScript | In Blood | WebAssembly part |
|---|---:|---:|---:|
| Counter | 0.3 | 13.0 | 9.1 |
| Groceries | 1.1 | 26.0 | 21.4 |
| Numbers | 1.0 | 23.0 | 18.7 |

Most of that is Blood's library, and your app only needs it once. When Vite builds an app with several Blood components, it puts what they have in common into one shared file, and each component adds a small file of its own:

| Blood components in the app | Download, in kB | If nothing were shared |
|---:|---:|---:|
| 1 | 13.0 | 13.0 |
| 2 | 30.3 | 35.7 |
| 4 | 54.0 | 72.4 |
| 8 | 72.1 | 133.0 |

A page only loads the shared file and the components that it shows. The next page loads just the components that are new. The shared file grows with your app, so a page with a single small component can download more than it would alone. If most of your pages are like that, use `blood({ share: false })`.

## What you need

You only need these on the machine that builds your app. The result runs in any current browser.

- **Blood 0.0.23.** Unpack [the release for your system](https://github.com/anomalyco/blood/releases/tag/v0.0.23), and put `blood` on your PATH or at `~/.blood/bin/blood`. On Windows, use its installer, shown below.
- **Clang 21 or newer.** If yours has an unusual name, set the environment variable `BLOOD_CC` to it.
- **`wasm-ld`, at least as new as your Clang.** It is part of LLD. If you have a Rust toolchain, the one inside it is found automatically.
- **Vite 8**, with or without SvelteKit.

On Windows 10 or 11 on x64, these commands in PowerShell install the first three. Open a new window afterwards:

```powershell
winget install --exact --id LLVM.LLVM
winget install --exact --id Microsoft.VCRedist.2015+.x64
curl.exe -fLO --retry 5 https://raw.githubusercontent.com/anomalyco/blood/v0.0.23/tools/install/install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1 -Version 0.0.23
```

LLVM has Clang and `wasm-ld`. They are found in `C:\Program Files\LLVM`, also without a PATH. You don't need Visual Studio.

We test this on Linux and Windows. macOS should work.

If something is missing, the build stops and tells you what.

## Set it up

```bash
npm install -D blood-runes svelte@5.63.0
```

Then add the `blood()` plugin, which runs Blood for you. With SvelteKit:

```js
// vite.config.js
import { sveltekit } from '@sveltejs/kit/vite';
import * as compiler from 'blood-runes';
import { blood } from 'blood-runes/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [blood(), sveltekit({ compiler })]
});
```

Without SvelteKit, write `svelte({ compiler })` instead of `sveltekit({ compiler })`.

The first start takes a few seconds. After that, only the components you change are built again. `vite build` builds them all together, which takes about 4 seconds for ten components.

`blood()` takes three options:

- `blood` is the path of the Blood program.
- `optimize` is `'s'` by default, for small and fast code. `'z'` is about 7% smaller, but sorting took 40% longer with it. You can also set `'1'`, `'2'` or `'3'`. In our examples they were larger and no faster.
- `share` is `true` by default. With `false`, each component has its own copy of Blood's library.

**The playground on this site can't run Blood components.** Turning Blood into WebAssembly takes Clang and a linker, and those are native programs. The playground only shows the JavaScript that surrounds the Blood code.

## Writing a component

If you are new to Blood, run `blood guide language` for a short introduction.

### State

```svelte
<script lang="blood">
	struct Todo { id: i64, text: str, done: bool }

	let todos: Vec<Todo> = $state([])
	let text: str = $state("")
	let left: u64 = $derived(todos.filter({ todo => !todo.done }).len())
	let next: i64 = 1

	fn add() {
		todos.push(Todo { id: next, text: text.clone(), done: false })
		next += 1
		text = ""
	}
</script>
```

- Every `$state` and `$derived` needs a type. You can leave it out if a `$state` starts as a plain number, text, `true` or `false`.
- State is an ordinary value without proxies, so there is no `$state.raw`.
- A `let` without a rune, like `next`, keeps its value for the life of the component, but changing it doesn't update the page.
- Functions in the script read and change state by its name.
- `$derived({ … })` can hold a block of code. Its last line is the value.

### Effects

```svelte
<script lang="blood">
	import { save } from './storage.js'

	let text: str = $state("")

	$effect { save("text", text) }
</script>
```

An effect is a block, without an arrow function. `$effect.pre` works too. Imports are JavaScript, and they have to come first in the script.

### Props

```svelte
<script lang="blood">
	let { label, size = 10, value = $bindable(0), onpick, children }: {
		label: str
		size: i64
		value: i64
		onpick: (i64) -> ()
		children: Option<Snippet>
	} = $props()
</script>

<button onclick={() => onpick(value)}>{label}</button>
{@render children()}
```

- Every prop needs a type. You can also declare them in a `struct`, as in `let { label }: Props = $props()`.
- An optional prop needs a default value or an `Option` type.
- A callback has a type like `(i64, str) -> ()`. It can't return anything.
- A JavaScript parent passes props as it would to any component. If a value has the wrong type, you get an error that names the prop.

### Events

```svelte
<button onclick={add}>Add</button>
<button onclick={() => count += 1}>One more</button>
<input onkeydown={(event) => if event.key == "Enter" { event.preventDefault(); add() }} />
```

A handler is either the name of a function without parameters, or an arrow followed by Blood code. It can call `preventDefault()`, `stopPropagation()` and `stopImmediatePropagation()` on the event, and read these properties:

- **Keys:** `key`, `code`, `repeat`, `isComposing`, `ctrlKey`, `shiftKey`, `altKey`, `metaKey`
- **Pointer:** `clientX`, `offsetX`, `pageX`, `screenX`, `movementX`, `deltaX` and their `Y` counterparts, `button`, `buttons`, `detail`, `pressure`, `pointerId`, `pointerType`, `isPrimary`
- **Element:** `value`, `checked`, `valueAsNumber`, `id`, `name`, `scrollTop` and `scrollLeft` of `currentTarget` or `target`
- **Other:** `type`, `inputType`, `animationName`, `propertyName`, `timeStamp`, `defaultPrevented`

### Templates

Expressions in the template are Blood. Everything around them is ordinary Svelte.

```svelte
{#if user is .Some(person)}<p>{person.name}</p>{/if}
{#each items as item, i (item.id)}<li>{i + 1}: {item.name}</li>{/each}
{#each 0..5 as n}{n * n}{/each}
<p class={["box", if open { "open" } else { "" }]} style:color>…</p>
{#snippet row(item: Item)}<td>{item.name}</td>{/snippet}
```

- Snippet parameters need types.
- Actions, transitions, animations and attachments have to come from JavaScript. You can pass their options as a `struct`.
- `bind:` takes a variable, or a field or item inside one. When someone empties an input that is bound to a number, the number keeps its last value. With `Option<f64>` it becomes `.None`.

### Passing values to JavaScript

Props, callbacks, snippets, imported functions and text all pass values between Blood and JavaScript. These types can cross:

| Blood | JavaScript |
|---|---|
| Numbers | `number`, or `bigint` for whole numbers that `number` can't hold exactly |
| `bool`, `str` | `boolean`, `string` |
| `Option<T>` | the value or `undefined`. `null` also becomes `.None` |
| `Vec<T>`, tuples of 2 or 3 | an array |
| A `struct` from the script | an object with the same names |
| An `enum` from the script, without fields | the name, as a string |

Values are copied when they cross. You can use other types, such as `Map`, inside the component.

## How it differs from JavaScript components

- **JavaScript runs last.** When Blood calls an imported function or a callback, the call happens after the Blood function has returned. That is why it can't give a value back.
- **Effects depend on everything they mention.** `$effect { if a { save(b) } }` runs again when `b` changes, even while `a` is false. In JavaScript it wouldn't.
- **Changing a value and changing it back does nothing.** If one handler does both to a number, `bool` or `str`, no effect runs.
- **Mistakes with numbers stop the component.** An overflow, an index out of range or a division by zero gives an error that says what happened, and that component stops working. Components created afterwards are fine.

## What doesn't work

The compiler reports each of these as an error and shows where it is:

| Not supported | Use instead |
|---|---|
| `{#await}`, promises | Wait in a JavaScript component, and pass the result as a prop |
| `bind:this`, `bind:files` | `use:` or `{@attach}` with an imported function |
| `bind:group`, `bind:` with a pair of functions | The value together with an event handler |
| Spread attributes, `...rest` props | Each attribute or prop by name |
| `$inspect`, `{@debug}` | `$effect { console.log(value) }` |
| `$state.raw`, `$derived.by`, `$effect.root`, `$effect.tracking`, `$props.id`, `$host` | See [State](#state) and [Effects](#effects) |
| A cleanup function returned from an effect | Nothing yet |
| `<slot>`, `on:click`, `let:`, `<svelte:component>` | Snippets, `onclick`, `{#if}` |
| Custom elements | A JavaScript component around it |
| `export` from the script | A callback, or a prop with `$bindable()` |
| `<script module lang="blood">` | Put types and functions in the main script. A `<script module>` in JavaScript works |
| Blood packages other than the standard library | Nothing yet |
| Files, network and clock from Blood | An imported JavaScript function |
| `parse`, and writing output with [the `runes` command](command.md) | The command can still check the component for errors |
| More than 64 variables or 64 `$derived` values | A `struct` that groups them |

The Svelte extension and `svelte-check` both report the script as broken JavaScript. [`runes check`](type-checking.md#components-with-blood) and [`runes lsp`](editors.md), its counterpart for editors, know their props and check how other components use them. The server also checks the Blood code while you type.

## How it works

The compiler splits the component in two: a Blood program that holds the state, and an ordinary Svelte component that displays it. `compile` returns both, as `blood.code` and `js.code`. [DESIGN.md](https://github.com/aewing/blood-runes/blob/master/DESIGN.md#stage-2-blood-components) explains how the two work together and why we built it this way.
