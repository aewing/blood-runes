import { load } from '#wasm';
import { CompileError, CompileWarning } from './diagnostics.js';
import { BloodModule, InternalError } from './module.js';
import { validate_component_options, validate_module_options } from './options.js';
import { css_map, js_map } from './source-map.js';
import { units } from './units.js';

/** @type {BloodModule | undefined} */
let blood;

/**
 * @param {string} name
 * @param {(string | number | Uint8Array)[]} args
 * @param {(question: any) => string} [answer]
 * @param {(warning: CompileWarning) => void} [warn]
 */
export function call(name, args, answer, warn = () => {}) {
	blood ??= new BloodModule(load());
	const text = blood.call(name, args, answer);
	const result = JSON.parse(text);
	if (text.includes('"regex":{') || text.includes('"bigint":"')) revive(result);
	// an error comes with the warnings from before it
	for (const warning of result.warnings ?? []) warn(new CompileWarning(warning));
	if (result.error) throw new CompileError(result.error);
	if (result.badMap) throw new SyntaxError(`The source map of a preprocessor can't be used: ${result.badMap}`);
	if (result.badOptions) throw new InternalError('the compiler and its wrapper are from different versions');
	return result;
}

/**
 * Gives regular expressions and big integers in a tree their value, which JSON doesn't have.
 * @param {any} node
 */
function revive(node) {
	if (node === null || typeof node !== 'object') return;
	if (node.type === 'Literal') {
		if (node.bigint) node.value = BigInt(node.bigint);
		if (!node.regex) return;
		try {
			node.value = new RegExp(node.regex.pattern, node.regex.flags);
		} catch {
			// this version of JavaScript doesn't know it yet
			node.value = null;
		}
		return;
	}
	for (const key in node) revive(node[key]);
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
 * Compiles a component, always in runes mode.
 * @param {string} source
 * @param {any} options
 */
export function compile(source, options) {
	source = without_bom(source);
	const context = start(options);
	const validated = validate_component_options(options, '', context);
	const about = { filename: validated.filename };
	if (validated.runes(about) === false) {
		throw new CompileError({
			code: 'legacy_mode_unsupported',
			message: 'The `runes: false` option asks for legacy mode, which Blood Runes does not have. Remove the option and use runes',
			filename: context.filename
		});
	}

	const renderer = validated.experimental.customRenderer(about);
	const map = validated.sourcemap;
	const passed = JSON.stringify({
		...request(validated),
		name: validated.name,
		hasRenderers: renderer !== undefined,
		customRenderer: renderer ?? undefined,
		injectCss: validated.css(about) === 'injected',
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
	});
	const result = call(
		'runes_compile',
		[source, passed],
		({ needsHash: { css, filename, name } }) => validated.cssHash({ css, filename, name, hash }),
		context.warn
	);

	const { js, css, blood } = result;
	if (blood) {
		units.list.set(blood.name, { ...blood, source, filename: context.filename });
		if (!units.has_plugin && typeof process === 'object') {
			context.warn(
				new CompileWarning({
					code: 'blood_needs_plugin',
					message: 'A component with `<script lang="blood">` only works with the Vite plugin `blood()` from `blood-runes/vite`, which builds its program',
					filename: context.filename
				})
			);
		}
	}
	/** @type {any} */
	let ast;
	return {
		js: js && { code: js.code, map: js_map(js.map, source) },
		css: css && { code: css.code, map: css_map(css.map, source), hasGlobal: css.hasGlobal },
		warnings: context.warnings,
		metadata: { runes: true },
		// the program of a component with Blood, which the Vite plugin builds
		...(blood && { blood: { name: blood.name, code: blood.code } }),
		// few tools use the tree, so it is only made when one does
		get ast() {
			return (ast ??= call('runes_compiled_tree', [source, passed, options.modernAst ? 1 : 0]));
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
 * The tree of a component. Without `modern` it has the form that it had in Svelte 4.
 * @param {string} source
 * @param {{ modern?: boolean, loose?: boolean }} [options]
 */
export function parse(source, { modern, loose } = {}) {
	return call('runes_parse', [without_bom(source), loose ? 1 : 0, modern ? 1 : 0]);
}

/** @param {string} source */
export function parseCss(source) {
	return call('runes_parse_css', [without_bom(source)]);
}
