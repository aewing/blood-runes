export { compile, compileModule, parse, parseCss } from './compiler.js';
export { migrate } from './migrate.js';
export { InternalError } from './module.js';
export { preprocess } from './preprocess.js';
export { print } from './print.js';

/** The version of Svelte whose runtime the output needs. */
export const VERSION = '5.63.0';

/**
 * Svelte 5 has this only to say where it went.
 * @deprecated Import it from `estree-walker`.
 * @returns {never}
 */
export function walk() {
	throw new Error(
		`'svelte/compiler' no longer exports a \`walk\` utility — please import it directly from 'estree-walker' instead`
	);
}
