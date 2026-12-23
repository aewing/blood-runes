// Stands in for `svelte/compiler` while Svelte's own tests run, and counts what it compiles.
import fs from 'node:fs';
import * as runes from '../../npm/src/index.js';

export * from '../../npm/src/index.js';

/** Written at once, because workers can end without notice. */
const count = (what) => fs.appendFileSync(process.env.RUNES_COUNTS, `${what}\n`);

export function compile(source, options) {
	try {
		const result = runes.compile(source, options);
		count(result.metadata.runes ? 'runes' : 'legacy');
		return result;
	} catch (error) {
		count('error');
		throw error;
	}
}

export function compileModule(source, options) {
	count('module');
	return runes.compileModule(source, options);
}
