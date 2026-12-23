# API

You only need this page if your own code calls the compiler. In an app, [the Vite plugin does that for you](getting-started.md).

`blood-runes` exports the same functions as `svelte/compiler`, and they take the same options with the same defaults. [Svelte's documentation](https://svelte.dev/docs/svelte/svelte-compiler) therefore applies here too.

```js
import { compile } from 'blood-runes';

const { js, css, warnings } = compile('<h1>Hello</h1>', { filename: 'Hello.svelte' });
```

## Functions

| Function | Returns |
|---|---|
| `compile(source, options)` | The JavaScript and CSS for a component, with source maps and warnings |
| `compileModule(source, options)` | The same for a `.svelte.js` or `.svelte.ts` file |
| `parse(source, options)` | The syntax tree of a component. Pass `modern: true` for Svelte 5's format |
| `parseCss(source)` | The syntax tree of a stylesheet |
| `print(ast, options)` | Source code, made from a syntax tree |
| `preprocess(source, preprocessors, options)` | A promise for the source after your preprocessors have run |
| `migrate(source, options)` | A Svelte 4 component rewritten in Svelte 5 syntax |

`VERSION` is the version of Svelte that the output matches.

For a [Blood component](blood-components.md), `compile` also returns `blood.code`, the program that the Vite plugin then builds.

## Errors

A mistake in a component throws a `CompileError`, as it does in Svelte.

Blood Runes adds one class of its own, `InternalError`. You get it when the compiler itself fails, or when a file is nested too deeply for it. The error doesn't affect later calls.

## Use it in a browser

The package runs in browsers too. Importing it loads one WebAssembly file, which is 4.2 MB, or 1.5 MB with gzip. Once the import has finished, every function works as it does in Node.

Vite must not bundle the package, or it won't find the WebAssembly file in development and on the server:

```js
// vite.config.js
export default defineConfig({
	optimizeDeps: { exclude: ['blood-runes'] },
	ssr: { external: ['blood-runes'] },
	build: { target: 'es2022' }
});
```
