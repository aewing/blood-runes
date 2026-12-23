// Stands in for `svelte/compiler` while Svelte's own tests run. Components that Svelte puts in legacy
// mode go to Svelte. Errors of our compiler never do.
import fs from 'node:fs';
import * as svelte from 'svelte/compiler';
import { compile_component, compileModule as compile_module, parse, parseCss } from '../../npm/src/compiler.js';

export * from 'svelte/compiler';
export { parse, parseCss };

/** Written at once, because workers can end without notice. */
const count = (what) => fs.appendFileSync(process.env.RUNES_COUNTS, `${what}\n`);

export function compile(source, options) {
	let result;
	try {
		result = compile_component(source, options, true);
	} catch (error) {
		count('error');
		throw error;
	}
	count(result ? 'ours' : 'legacy');
	return result ?? svelte.compile(source, options);
}

export function compileModule(source, options) {
	count('module');
	return compile_module(source, options);
}
