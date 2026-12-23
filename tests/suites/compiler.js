// Stands in for `svelte/compiler` while Svelte's own tests run. Many of those tests are about legacy mode,
// which our compiler doesn't have. Svelte's compiler says which files those are, and compiles them.
import fs from 'node:fs';
import * as svelte from 'svelte/compiler';
import * as runes from '../../npm/src/index.js';

export * from 'svelte/compiler';
export const { migrate, parse, parseCss, print } = runes;

/** Written at once, because workers can end without notice. */
const count = (what) => fs.appendFileSync(process.env.RUNES_COUNTS, `${what}\n`);

/** The result, or the error in its place. */
const attempt = (compile, source, options) => {
	try {
		return { result: compile(source, options) };
	} catch (error) {
		return { error };
	}
};

/** Whether Svelte compiles a component in legacy mode. The filter of the test must not see this. */
function is_legacy(source, options) {
	const quiet = { ...options, warningFilter: () => true };
	const { result, error } = attempt(svelte.compile, source, quiet);
	if (result) return !result.metadata.runes;
	// an error doesn't say in which mode it was, so it is one of runes mode if that gives it too
	return attempt(svelte.compile, source, { ...quiet, runes: true }).error?.code !== error.code;
}

export function compile(source, options) {
	if (is_legacy(source, options)) {
		count('legacy');
		return svelte.compile(source, options);
	}
	const { result, error } = attempt(runes.compile, source, options);
	count(error ? 'error' : 'ours');
	if (error) throw error;
	return result;
}

export function compileModule(source, options) {
	count('module');
	return runes.compileModule(source, options);
}
