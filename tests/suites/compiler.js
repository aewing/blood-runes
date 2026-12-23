// Stands in for `svelte/compiler` while Svelte's own tests run. Many of those tests are about legacy mode,
// which our compiler doesn't have. Svelte's compiler says which files those are, and compiles them.
import fs from 'node:fs';
import * as svelte from 'svelte/compiler';
import * as runes from '../../npm/src/index.js';

export * from '../../npm/src/index.js';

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

const with_values = (tree) => {
	if (Array.isArray(tree)) return tree.map(with_values);
	if (tree === null || Object.getPrototypeOf(tree) !== Object.prototype) return tree;
	const entries = Object.entries(tree).filter(([, value]) => value !== undefined);
	return Object.fromEntries(entries.map(([key, value]) => [key, typeof value === 'object' ? with_values(value) : value]));
};

/** Whether Svelte compiles a component in legacy mode. The filter of the test must not see this. */
function is_legacy(source, options) {
	// `compatibility` only gives a warning, and only the first time
	const { compatibility, ...others } = options;
	const quiet = { ...others, warningFilter: () => true };
	const { result, error } = attempt(svelte.compile, source, quiet);
	if (result) return !result.metadata.runes;
	// an error doesn't say in which mode it was, so it is one of runes mode if that gives it too
	return attempt(svelte.compile, source, { ...quiet, runes: true }).error?.code !== error.code;
}

export function compile(source, options) {
	if (is_legacy(source, options)) {
		count('legacy');
		const result = svelte.compile(source, options);
		// a test compares this with what our `parse` gives, which has no keys without a value
		if (result.ast) Object.defineProperty(result, 'ast', { value: with_values(result.ast) });
		return result;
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
