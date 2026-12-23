# Blood components

A Svelte component can have its script in [Blood](https://github.com/anomalyco/blood) instead of JavaScript, a typed language that compiles to WebAssembly. Its template and styles are the same as in any other component, and it works next to components in JavaScript and TypeScript.

**This is experimental, and no release of the npm package has it yet.** For now you need [a build of the repository](#set-it-up). Blood itself is pre-alpha.

The three examples below are running. The site was built from the files that you see, by this compiler.

## A counter

[Counter.svelte](examples/Counter.svelte)

`$state` and `$derived` work as you know them. What is new is the types: `i64` is a whole number.

## A list that you can edit

[Groceries.svelte](examples/Groceries.svelte)

`bind:value={item.name}` and `item.count += 1` change the item in the list. The animation is Svelte's own, imported from JavaScript, and `struct Flip` has its options.

## A computation over many numbers

[Numbers.svelte](examples/Numbers.svelte)

Move a slider, and Blood makes up to a million numbers, sorts them and counts them for the chart. JavaScript only gets the 40 bars and three results.

## Should you use it?

Use it for a component that computes a lot over numbers or lists, or because you want to write Blood. Otherwise write JavaScript: the component is much smaller, and nobody needs another toolchain.

This is what a page loads for one component, in kB with gzip, without Svelte's runtime:

| Component | In JavaScript | In Blood | of which WebAssembly |
|---|---:|---:|---:|
| Counter | 0.3 | 12.7 | 9.0 |
| Groceries | 1.1 | 25.1 | 20.7 |
| Numbers | 1.0 | 21.5 | 17.3 |

About 3.5 kB of that is JavaScript that all Blood components share. The WebAssembly of each component brings the parts of Blood's library that it uses, also when another component has them too.

And this is the time in milliseconds from an event until the page has changed, before the browser draws it:

| | JavaScript | Blood |
|---|---:|---:|
| Click on the counter | 0.006 | 0.010 |
| Create the counter | 0.10 | 0.17 |
| Create 1,000 rows | 8.3 | 5.7 |
| Change every 10th of 1,000 rows | 0.2 | 0.5 |
| Remove one of 1,000 rows | 1.9 | 0.4 |
| 1,000,000 numbers, as in the example | 187 | 43 |
| The same without sorting | 43 | 16 |

- **Small updates are slower in Blood**, because each one crosses between JavaScript and WebAssembly.
- **Lists are about even.** The JavaScript here uses `$state`, which wraps each row. With `$state.raw` and copied lists, it creates 1,000 rows in 5.4 ms and removes one in 0.2 ms.
- **Sorting is most of the JavaScript time** in the example with numbers.

These are medians of five runs in Chromium on Linux, on an Intel Xeon at 2.1 GHz. `node bench.js` in `tests/blood` measures them again.

## What you need

Only the machine that builds your app needs these. The result runs in any current browser.

- **Blood 0.0.19.** Unpack [the release for your system](https://github.com/anomalyco/blood/releases/tag/v0.0.19), and put `blood` on the PATH or at `~/.blood/bin/blood`.
- **Clang 21 or newer.** If it has an unusual name, put that into the variable `BLOOD_CC`.
- **`wasm-ld`, at least as new as Clang.** It is a part of LLD. The one inside a Rust toolchain also works, and is found by itself.
- **Vite 8**, or SvelteKit with it.

This is tested on Linux. macOS should work, and Windows does not yet.

If one of them is missing, the build stops and says so. Without Blood there is nothing to fall back on.

## Set it up

Until a release has it, build the package from the repository. `tools/setup.sh` installs Blood for you, and needs Clang to be there:

```bash
git clone https://github.com/aewing/blood-runes
cd blood-runes
tools/setup.sh
export PATH="$HOME/.blood/bin:$PATH"
tools/build-wasm.sh
cd ../my-app
npm install -D ../blood-runes/npm svelte@5.63.0
```

Then add the plugin `blood()`, which runs Blood for you. With SvelteKit:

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

With Vite alone, write `svelte({ compiler })` in place of `sveltekit({ compiler })`.

The first build of a component takes some seconds. After that, only components that changed are built again.

`blood()` has two options: `blood`, the path of the program, and `optimize`, which is `'z'` for a small result unless you choose `'s'`, `'1'`, `'2'` or `'3'`. In our examples `'3'` was larger and not faster.

**The playground on this site can't run Blood components.** Blood can check and interpret code in a browser, with [`blood-web`](https://www.npmjs.com/package/blood-web), but making WebAssembly takes Clang and a linker, which are native programs. The playground only shows the JavaScript around the Blood code.

## Writing a component

If Blood is new to you, `blood guide language` prints a short introduction.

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

- `$state` and `$derived` need a type, unless a `$state` starts with a plain number, text, `true` or `false`.
- State is an ordinary value. There are no proxies, so `$state.raw` doesn't exist.
- A `let` without a rune, like `next`, is kept for the component, and the page does not follow it.
- Functions of the script can use and change the state by its name.
- `$derived({ … })` can hold a block of code whose last line is the value.

### Effects

```svelte
<script lang="blood">
	import { save } from './storage.js'

	let text: str = $state("")

	$effect { save("text", text) }
</script>
```

An effect is a block, without an arrow. `$effect.pre` works too. The import is JavaScript, and has to come before everything else.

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

- Every prop needs a type. A `struct` of the script can hold them, as in `let { label }: Props = $props()`.
- A prop that can be missing needs a default, or an `Option` type.
- Callbacks have a type like `(i64, str) -> ()`. They can't return anything.
- A parent in JavaScript passes the same props as to any component. A value of the wrong type is an error that names the prop.

### Events

```svelte
<button onclick={add}>Add</button>
<button onclick={() => count += 1}>One more</button>
<input onkeydown={(event) => if event.key == "Enter" { event.preventDefault(); add() }} />
```

A handler is the name of a function without parameters, or an arrow with Blood after it. Blood can read these of an event, and call `preventDefault()`, `stopPropagation()` and `stopImmediatePropagation()`:

- **Keys:** `key`, `code`, `repeat`, `isComposing`, `ctrlKey`, `shiftKey`, `altKey`, `metaKey`
- **Pointer:** `clientX`, `offsetX`, `pageX`, `screenX`, `movementX`, `deltaX` and the same with `Y`, `button`, `buttons`, `detail`, `pressure`, `pointerId`, `pointerType`, `isPrimary`
- **Element:** `value`, `checked`, `valueAsNumber`, `id`, `name`, `scrollTop` and `scrollLeft` of `currentTarget` or `target`
- **Other:** `type`, `inputType`, `animationName`, `propertyName`, `timeStamp`, `defaultPrevented`

### Templates

Expressions in the template are Blood, and everything around them is Svelte's.

```svelte
{#if user is .Some(person)}<p>{person.name}</p>{/if}
{#each items as item, i (item.id)}<li>{i + 1}: {item.name}</li>{/each}
{#each 0..5 as n}{n * n}{/each}
<p class={["box", if open { "open" } else { "" }]} style:color>…</p>
{#snippet row(item: Item)}<td>{item.name}</td>{/snippet}
```

- The parameters of a snippet need types.
- Actions, transitions, animations and attachments have to be imported from JavaScript. Their options can be a `struct`.
- `bind:` takes a variable or a part of one. If a number is bound to an input that is empty, it keeps its last value. With `Option<f64>` it becomes `.None`.

### Which values can cross

Values cross between Blood and JavaScript in props, callbacks, snippets, imported functions and text.

| Blood | JavaScript |
|---|---|
| Numbers | `number`, or `bigint` for whole numbers that `number` can't hold exactly |
| `bool`, `str` | `boolean`, `string` |
| `Option<T>` | the value, or `undefined`. `null` also becomes `.None` |
| `Vec<T>`, tuples of 2 or 3 | an array |
| A `struct` of the script | an object with the same names |
| An `enum` of the script without fields | the name, as a string |

Values are copied. Something else, such as a `Map`, can be used inside the component but not cross.

## What is different from Svelte

- **JavaScript runs last.** A call to an imported function or a callback happens when the Blood function that made it has returned. So it can't give a value back.
- **Dependencies come from the source.** `$effect { if a { save(b) } }` also runs when `b` changes while `a` is false. In JavaScript it wouldn't.
- **A value that ends up the same is no change.** If a handler sets a number, `bool` or `str` to something else and back, effects don't run.
- **Numbers don't wrap or turn into others.** An overflow, an index out of range or a division by zero stops the component with an error that names it. That copy of the program is given up. Components that are created later work.

## What doesn't work

Each of these is an error at its place in the file:

| Not supported | Instead |
|---|---|
| `{#await}`, promises | Wait in a JavaScript component, and pass the result as a prop |
| `bind:this`, `bind:files` | `use:` or `{@attach}` with an imported function |
| `bind:group`, `bind:` with a pair of functions | The value and an event |
| Spread attributes, `...rest` props | Name each one |
| `$inspect`, `{@debug}` | `$effect { console.log(value) }` |
| `$state.raw`, `$derived.by`, `$effect.root`, `$effect.tracking`, `$props.id`, `$host` | See [State](#state) and [Effects](#effects) |
| A function that an effect returns, to clean up | None yet |
| `<slot>`, `on:click`, `let:`, `<svelte:component>` | Snippets, `onclick`, `{#if}` |
| Custom elements | A JavaScript component around it |
| `export` from the script | A callback, or a prop with `$bindable()` |
| `<script module lang="blood">` | Types and functions can be in the other script. A `<script module>` in JavaScript works |
| Blood packages other than the standard library | None yet |
| Files, network and clock in Blood | An imported function |
| `parse` of a Blood component, and [the `runes` command](command.md) for its output | The command can check the component |
| More than 64 variables or 64 deriveds in a component | A `struct` |

Editors don't know about this yet. The Svelte extension reports the script as broken JavaScript, and so does `svelte-check`.

## How it works

The compiler splits the component in two: a Blood program that holds the state, and an ordinary Svelte component that shows it. `compile` gives you both, as `js.code` and `blood.code`. The [design](https://github.com/aewing/blood-runes/blob/master/DESIGN.md#stage-2-blood-components) explains how they work together, and why.
