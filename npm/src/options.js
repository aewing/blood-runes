// Checks the compiler options like Svelte does, with the same defaults, errors and order.
import { option_error, option_warning } from './diagnostics.js';

/**
 * @typedef {{ filename: string | undefined, warn: (warning: any) => void }} Context
 * @typedef {(input: any, keypath: string, context: Context) => any} Validator
 */

const invalid = (/** @type {Context} */ context, /** @type {string} */ details) =>
	option_error('options_invalid_value', `Invalid compiler option: ${details}`, context.filename);

/** Svelte warns about each of these once per process. */
const warned = new Set();

const DEPRECATED = {
	options_deprecated_accessors: 'The `accessors` option has been deprecated. It will have no effect in runes mode',
	options_deprecated_component_api:
		'The `compatibility.componentApi` option has been deprecated. Remove it once you have migrated to `mount`, `hydrate` or `render`',
	options_deprecated_immutable: 'The `immutable` option has been deprecated. It will have no effect in runes mode',
	options_removed_enable_sourcemap:
		'The `enableSourcemap` option has been removed. Source maps are always generated now, and tooling can choose to ignore them',
	options_removed_hydratable: 'The `hydratable` option has been removed. Svelte components are always hydratable now',
	options_removed_loop_guard_timeout: 'The `loopGuardTimeout` option has been removed',
	options_renamed_ssr_dom: '`generate: "dom"` and `generate: "ssr"` options have been renamed to "client" and "server" respectively'
};

/**
 * @param {keyof typeof DEPRECATED} code
 * @param {Context} context
 */
function warn_once(code, context) {
	if (warned.has(code)) return;
	warned.add(code);
	context.warn(option_warning(code, DEPRECATED[code], context.filename));
}

/** @returns {Validator} */
const validator = (fallback, check) => (input, keypath, context) =>
	input === undefined ? fallback : check(input, keypath, context);

const string = (fallback) =>
	validator(fallback, (input, keypath, context) => {
		if (typeof input !== 'string') throw invalid(context, `${keypath} should be a string, if specified`);
		return input;
	});

const boolean = (fallback) =>
	validator(fallback, (input, keypath, context) => {
		if (typeof input !== 'boolean') throw invalid(context, `${keypath} should be true or false, if specified`);
		return input;
	});

const list = (options, fallback = options[0]) =>
	validator(fallback, (input, keypath, context) => {
		if (options.includes(input)) return input;
		const quoted = options.map((option) => `"${option}"`);
		throw invalid(
			context,
			options.length > 2
				? `${keypath} should be one of ${quoted.slice(0, -1).join(', ')} or ${quoted.at(-1)}`
				: `${keypath} should be either ${quoted[0]} or ${quoted[1]}`
		);
	});

const fun = (fallback) =>
	validator(fallback, (input, keypath, context) => {
		if (typeof input !== 'function') throw invalid(context, `${keypath} should be a function, if specified`);
		return input;
	});

/** A value, or a function that gives the value for a file. */
const parametric = (fallback, normalize = (value) => value) =>
	validator(fallback, (input, keypath, context) =>
		typeof input === 'function'
			? (...args) => normalize(input(...args), keypath, context)
			: () => normalize(input, keypath, context)
	);

/** @returns {Validator} */
const removed = (message) => (input, _, context) => {
	if (input !== undefined) throw option_error('options_removed', `Invalid compiler option: ${message}`, context.filename);
};

/** @returns {Validator} */
const warn_removed = (code) => (input, _, context) => {
	if (input !== undefined) warn_once(code, context);
};

/** @returns {Validator} */
const deprecate = (code, check) => (input, keypath, context) => {
	if (input !== undefined) warn_once(code, context);
	return check(input, keypath, context);
};

/** @returns {Validator} */
const object = (children) => (input, keypath, context) => {
	if ((input && typeof input !== 'object') || Array.isArray(input)) {
		throw invalid(context, `${keypath} should be an object`);
	}
	const path = (key) => (keypath ? `${keypath}.${key}` : key);
	for (const key in input) {
		if (!(key in children)) {
			throw option_error('options_unrecognised', `Unrecognised compiler option ${path(key)}`, context.filename);
		}
	}
	const output = {};
	for (const key in children) output[key] = children[key](input && input[key], path(key), context);
	return output;
};

/** The folder that file names in errors and warnings are relative to, unless an option names another. */
export const ROOT =
	typeof process !== 'undefined'
		? process.cwd?.()
		: // @ts-ignore
			typeof Deno !== 'undefined'
			? // @ts-ignore
				Deno.cwd()
			: undefined;

const common = {
	filename: string('(unknown)'),
	rootDir: string(ROOT),
	dev: boolean(false),
	generate: validator('client', (input, keypath, context) => {
		if (input === 'dom' || input === 'ssr') {
			warn_once('options_renamed_ssr_dom', context);
			return input === 'dom' ? 'client' : 'server';
		}
		if (input !== 'client' && input !== 'server' && input !== false) {
			throw invalid(context, `${keypath} must be "client", "server" or false`);
		}
		return input;
	}),
	warningFilter: fun(() => true),
	experimental: object({
		async: boolean(false),
		// gives the module of a renderer, `null` for the DOM, or `undefined` if the feature is off
		customRenderer: validator(
			() => undefined,
			(input, keypath, context) => {
				if (input === true) return () => null;
				if (typeof input === 'string') {
					if (/^\.\.?([/\\]|$)/.test(input)) {
						throw invalid(
							context,
							`${keypath} cannot be a relative path, because it would be resolved relative to each component. Use a package name, an alias or an absolute path instead (received "${input}")`
						);
					}
					return () => input;
				}
				if (typeof input === 'function') {
					return (options) => {
						const result = input(options);
						if (result !== null && typeof result !== 'string') {
							throw invalid(context, `${keypath} function must return a string or null`);
						}
						return result;
					};
				}
				throw invalid(context, `${keypath} should be true, a string or a function, if specified`);
			}
		)
	})
};

const component = {
	accessors: deprecate('options_deprecated_accessors', boolean(false)),
	css: parametric(
		() => 'external',
		(input, _, context) => {
			if (input === true || input === false) {
				throw invalid(
					context,
					'The boolean options have been removed from the css option. Use "external" instead of false and "injected" instead of true'
				);
			}
			if (input === 'none') {
				throw invalid(
					context,
					'css: "none" is no longer a valid option. If this was crucial for you, please open an issue on GitHub with your use case.'
				);
			}
			if (input !== 'external' && input !== 'injected') {
				throw invalid(context, `css should be either "external" (default, recommended) or "injected"`);
			}
			return input;
		}
	),
	// `undefined` is the hash that the compiler has built in
	cssHash: validator(undefined, (input, keypath, context) => {
		if (typeof input !== 'function') throw invalid(context, `${keypath} should be a function, if specified`);
		return (options) => {
			const result = input(options);
			// it is used as it is in selectors and keyframe names, so it must not need escaping
			if (typeof result !== 'string' || !/^(?:--|-?[a-zA-Z_\u0080-\uffff])[\w\u0080-\uffff-]*$/.test(result)) {
				throw invalid(
					context,
					`${keypath} must return a valid CSS class name that does not need escaping (received ${JSON.stringify(result)})`
				);
			}
			return result;
		};
	}),
	cssOutputFilename: string(undefined),
	customElement: parametric(
		() => false,
		(input, keypath, context) => {
			if (typeof input !== 'boolean') throw invalid(context, `${keypath} should be true or false`);
			return input;
		}
	),
	discloseVersion: boolean(true),
	immutable: deprecate('options_deprecated_immutable', boolean(false)),
	legacy: removed(
		'The legacy option has been removed. legacy.componentApi was renamed to compatibility.componentApi, which is now deprecated'
	),
	compatibility: object({
		componentApi: deprecate('options_deprecated_component_api', list([4, 5], 5))
	}),
	loopGuardTimeout: warn_removed('options_removed_loop_guard_timeout'),
	name: string(undefined),
	namespace: list(['html', 'mathml', 'svg']),
	modernAst: boolean(false),
	outputFilename: string(undefined),
	preserveComments: boolean(false),
	fragments: list(['html', 'tree']),
	preserveWhitespace: boolean(false),
	runes: parametric(() => undefined),
	hmr: boolean(false),
	sourcemap: validator(undefined, (input) => input),
	enableSourcemap: warn_removed('options_removed_enable_sourcemap'),
	hydratable: warn_removed('options_removed_hydratable'),
	format: removed(
		'The format option has been removed in Svelte 4, the compiler only outputs ESM now. Remove "format" from your compiler options. ' +
			'If you did not set this yourself, bump the version of your bundler plugin (vite-plugin-svelte/rollup-plugin-svelte/svelte-loader)'
	),
	tag: removed(
		'The tag option has been removed in Svelte 5. Use `<svelte:options customElement="tag-name" />` inside the component instead. ' +
			'If that does not solve your use case, please open an issue on GitHub with details.'
	),
	sveltePath: removed(
		'The sveltePath option has been removed in Svelte 5. ' +
			'If this option was crucial for you, please open an issue on GitHub with your use case.'
	),
	errorMode: removed(
		'The errorMode option has been removed. If you are using this through svelte-preprocess with TypeScript, ' +
			'use the https://www.typescriptlang.org/tsconfig#verbatimModuleSyntax setting instead'
	),
	varsReport: removed(
		'The vars option has been removed. If you are using this through svelte-preprocess with TypeScript, ' +
			'use the https://www.typescriptlang.org/tsconfig#verbatimModuleSyntax setting instead'
	)
};

export const validate_module_options = object({
	...common,
	...Object.fromEntries(Object.keys(component).map((key) => [key, () => {}]))
});

export const validate_component_options = object({ ...common, ...component });
