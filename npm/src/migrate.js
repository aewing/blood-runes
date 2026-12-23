import { call } from './compiler.js';
import { CompileError } from './diagnostics.js';
import { validate_component_options } from './options.js';

/** The error that Svelte would have caught. */
function error_from(failure) {
	if (failure.code) return new CompileError(failure);
	const Kind = { RangeError, TypeError }[failure.kind] ?? Error;
	return new Kind(failure.message);
}

/**
 * Turns the syntax of Svelte 4 into runes, event attributes and render tags, as far as that is possible.
 * The code has comments with `@migration-task` where something is left to do.
 * @param {string} source
 * @param {{ filename?: string, use_ts?: boolean }} [options]
 * @returns {{ code: string }}
 */
export function migrate(source, { filename, use_ts } = {}) {
	const { rootDir } = validate_component_options({}, '', { filename, warn() {} });
	const { code, hasTask, failure } = call('runes_migrate', [source, JSON.stringify({ filename, rootDir, useTs: !!use_ts })]);
	if (failure) console.error('Error while migrating Svelte code', error_from(failure));
	if (hasTask) {
		const file = filename ? `\`${filename}\`` : "a file (unfortunately we don't know the name)";
		console.log(`One or more \`@migration-task\` comments were added to ${file}, please check them and complete the migration manually.`);
	}
	return { code };
}
