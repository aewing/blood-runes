import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CompileError, CompileWarning } from './diagnostics.js';
import { BloodModule, InternalError } from './module.js';
import { validate_component_options, validate_module_options } from './options.js';
import { css_map, js_map } from './source-map.js';
import * as svelte from 'svelte/compiler';

// not with `new URL`, which is another class in tests that simulate a browser
const wasm = join(dirname(fileURLToPath(import.meta.url)), '../dist/runes.wasm');

/** @type {BloodModule | undefined} */
let blood;

/**
 * @param {string} name
 * @param {(string | number)[]} args
 * @param {(question: any) => string} [answer]
 * @param {(warning: CompileWarning) => void} [warn]
 */
function call(name, args, answer, warn = () => {}) {
	blood ??= new BloodModule(readFileSync(wasm));
	const result = blood.call(name, args, answer);
	// an error comes with the warnings from before it
	for (const warning of result.warnings ?? []) warn(new CompileWarning(warning));
	if (result.error) throw new CompileError(result.error);
	if (result.badMap) throw new SyntaxError(`The \`sourcemap\` option can't be used: ${result.badMap}`);
	if (result.badOptions) throw new InternalError('the compiler and its wrapper are from different versions');
	return result;
}

/** @param {string} source */
const without_bom = (source) => (source.charCodeAt(0) === 0xfeff ? source.slice(1) : source);

/** The hash that `cssHash` can use. */
function hash(text) {
	text = text.replace(/\r/g, '');
	let value = 5381;
	let i = text.length;
	while (i--) value = ((value << 5) - value) ^ text.charCodeAt(i);
	return (value >>> 0).toString(36);
}

/** @param {any} options */
function start(options) {
	const filename = options.filename?.replace(/\\/g, '/');
	/** @type {CompileWarning[]} */
	const warnings = [];
	const filter = options.warningFilter ?? (() => true);
	const warn = (warning) => {
		if (filter(warning)) warnings.push(warning);
	};
	return { warnings, warn, filename: filename === '(unknown)' ? undefined : filename };
}

/** What both kinds of files have in common. */
function request(options) {
	return {
		filename: options.filename,
		rootDir: options.rootDir,
		dev: options.dev,
		generate: options.generate === false ? 'none' : options.generate,
		isAsync: options.experimental.async
	};
}

/**
 * The result, or `undefined` if the component needs legacy mode and `leave_legacy` is on.
 * @param {string} source
 * @param {any} options
 * @param {boolean} [leave_legacy]
 */
export function compile_component(source, options, leave_legacy = false) {
	source = without_bom(source);
	const context = start(options);
	const validated = validate_component_options(options, '', context);
	const about = { filename: validated.filename };
	const runes = validated.runes(about);
	if (runes === false && leave_legacy) return;
	if (runes === false) {
		throw new CompileError({
			code: 'legacy_mode_unsupported',
			message: 'Blood Runes has no legacy mode. Remove the `runes: false` option, or turn on `fallback` to compile such components with Svelte',
			filename: context.filename
		});
	}

	const renderer = validated.experimental.customRenderer(about);
	const map = validated.sourcemap;
	const result = call(
		'runes_compile',
		[
			source,
			JSON.stringify({
				...request(validated),
				name: validated.name,
				hasRenderers: renderer !== undefined,
				customRenderer: renderer ?? undefined,
				injectCss: validated.css(about) === 'injected',
				runes: runes === true,
				leaveLegacy: leave_legacy,
				askCssHash: validated.cssHash !== undefined,
				cssOutputFilename: validated.cssOutputFilename,
				outputFilename: validated.outputFilename,
				customElement: validated.customElement(about),
				legacyApi: validated.compatibility.componentApi === 4,
				namespaceName: validated.namespace,
				preserveComments: validated.preserveComments,
				preserveWhitespace: validated.preserveWhitespace,
				treeFragments: validated.fragments === 'tree',
				hmr: validated.hmr,
				hideVersion: !validated.discloseVersion,
				sourcemap: map ? (typeof map === 'string' ? map : JSON.stringify(map)) : undefined
			})
		],
		({ needsHash: { css, filename, name } }) => validated.cssHash({ css, filename, name, hash }),
		context.warn
	);
	if (result.legacy) return;

	const { js, css } = result;
	/** @type {any} */
	let ast;
	return {
		js: js && { code: js.code, map: js_map(js.map, source) },
		css: css && { code: css.code, map: css_map(css.map, source), hasGlobal: css.hasGlobal },
		warnings: context.warnings,
		metadata: { runes: true },
		// few tools use the tree, so it is only made when one does
		get ast() {
			return (ast ??= parse(source, { modern: options.modernAst }));
		},
		set ast(value) {
			ast = value;
		}
	};
}

/**
 * @param {string} source
 * @param {any} options
 */
export function compileModule(source, options) {
	source = without_bom(source);
	const context = start(options);
	const validated = validate_module_options(options, '', context);
	const { js } = call('runes_compile_module', [source, JSON.stringify(request(validated))], undefined, context.warn);
	return {
		js: js && { code: js.code, map: js_map(js.map, source) },
		css: null,
		metadata: { runes: true },
		warnings: context.warnings,
		ast: null
	};
}

/**
 * @param {string} source
 * @param {{ modern?: boolean, loose?: boolean }} [options]
 */
export function parse(source, { modern, loose } = {}) {
	// the tree of Svelte 4, which is the default there
	if (!modern) return svelte.parse(source, { modern: false, loose });
	return call('runes_parse', [without_bom(source), loose ? 1 : 0]);
}

/** @param {string} source */
export function parseCss(source) {
	return call('runes_parse_css', [without_bom(source)]);
}
