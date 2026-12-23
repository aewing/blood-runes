import * as svelte from 'svelte/compiler';
import { compile_component, compileModule, parse, parseCss } from './compiler.js';

export { compileModule, parse, parseCss };
export { InternalError } from './module.js';
// These run the user's own JavaScript or work on trees that JavaScript has changed.
export { migrate, preprocess, print, VERSION, walk } from 'svelte/compiler';

/**
 * Compiles a component in runes mode.
 * @param {string} source
 * @param {import('svelte/compiler').CompileOptions} options
 */
export const compile = (source, options) => compile_component(source, options);

/**
 * A compiler with the exports of `svelte/compiler`. With `fallback`, Svelte's own compiler takes the
 * components that need legacy mode, and those that this one fails on.
 * @param {{ fallback?: boolean, onfallback?: (filename: string | undefined, reason: string) => void }} [settings]
 */
export function createCompiler({ fallback = false, onfallback = log } = {}) {
	if (!fallback) return { ...svelte, compile, compileModule, parse, parseCss };

	/** Runs `ours`, and `theirs` if that gives nothing or fails. Only an error that both have is thrown. */
	const attempt = (options, ours, theirs) => {
		let reason = 'it needs legacy mode';
		try {
			const result = ours();
			if (result) return result;
		} catch (error) {
			reason = `${/** @type {any} */ (error).code ?? error}`;
		}
		const result = theirs();
		onfallback(options.filename, reason);
		return result;
	};

	return {
		...svelte,
		parse,
		parseCss,
		compile: (source, options) =>
			attempt(options, () => compile_component(source, options, true), () => svelte.compile(source, options)),
		compileModule: (source, options) =>
			attempt(options, () => compileModule(source, options), () => svelte.compileModule(source, options))
	};
}

/**
 * @param {string | undefined} filename
 * @param {string} reason
 */
function log(filename, reason) {
	console.info(`blood-runes: Svelte compiled ${filename ?? 'a component'} (${reason})`);
}
