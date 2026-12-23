# API

You only need this page to call the compiler from your own code. In an app, [Vite does that](getting-started.md).

`blood-runes` exports the same functions as `svelte/compiler`. The options have the same names, defaults and checks, so [Svelte's documentation](https://svelte.dev/docs/svelte/svelte-compiler) applies.

```js
import { compile } from 'blood-runes';

const { js, css, warnings } = compile('<h1>Hello</h1>', { filename: 'Hello.svelte' });
```

| Function | What it gives |
|---|---|
| `compile(source, options)` | The JavaScript and CSS of a component, with source maps and warnings |
| `compileModule(source, options)` | The same for a `.svelte.js` or `.svelte.ts` file |
| `parse(source, options)` | The tree of a component. `modern: true` gives the form of Svelte 5 |
| `parseCss(source)` | The tree of a stylesheet |
| `print(ast, options)` | Source code from a tree |
| `preprocess(source, preprocessors, options)` | The source after preprocessors, as a promise |
| `migrate(source, options)` | A Svelte 4 component in the syntax of Svelte 5 |
| `VERSION` | The version of Svelte whose results these are |

For [a component with Blood](blood-components.md), the result of `compile` also has `blood.code`, the program that the Vite plugin builds. That is not in a release yet.

There is one more:

| Class | What it is |
|---|---|
| `InternalError` | Thrown for a bug in Blood Runes, or a file that is nested too deeply. The next call works again. Mistakes in a component throw a `CompileError`, as in Svelte |

## In a browser

The package also works in browsers. It loads one WebAssembly file of 3.7 MB, or 1.3 MB compressed, before its import is done. After that, all functions work as they do in Node.

Vite has to leave the package as it is, so that the file is found during development and on the server:

```js
// vite.config.js
export default defineConfig({
	optimizeDeps: { exclude: ['blood-runes'] },
	ssr: { external: ['blood-runes'] },
	build: { target: 'es2022' }
});
```
