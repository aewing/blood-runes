// Runs the user's preprocessors. Finding the tags, putting the results in and the source maps are in Blood.
import { call } from './compiler.js';
import { preprocessor_map } from './source-map.js';

/**
 * @typedef {{ code: string, map?: any, dependencies?: string[], attributes?: Record<string, string | boolean> }} Processed
 * @typedef {{ source: string, filename: string | undefined, file: string | null, maps: string[], dependencies: string[] }} State
 */

/** @param {any} map */
const to_json = (map) => (typeof map === 'string' ? JSON.stringify(JSON.parse(map)) : JSON.stringify(map));

/**
 * @param {State} state
 * @param {(options: any) => Processed | void | Promise<Processed | void>} run
 */
async function process_markup(state, run) {
	const processed = await run({ content: state.source, filename: state.filename });
	if (!processed) return;
	const map = processed.map && to_json(processed.map);
	if (processed.code != null) state.source = processed.code;
	if (map) state.maps.unshift(map);
	if (processed.dependencies) state.dependencies.push(...processed.dependencies);
}

/**
 * @param {Record<string, string | boolean> | undefined} attributes
 */
function write_attributes(attributes) {
	if (!attributes) return;
	const list = Object.entries(attributes).map(([name, value]) => (value === true ? name : `${name}="${value}"`));
	return list.length > 0 ? ` ${list.join(' ')}` : '';
}

/**
 * @param {State} state
 * @param {'script' | 'style'} name
 * @param {(options: any) => Processed | void | Promise<Processed | void>} run
 */
async function process_tags(state, name, run) {
	const { source: markup, filename, file } = state;
	const slice = (/** @type {[number, number]} */ range) => markup.slice(...range);
	/** @type {string[]} */
	const dependencies = [];

	const results = await Promise.all(
		call('runes_preprocess_tags', [markup, name]).map(async (/** @type {any} */ tag) => {
			const content = slice(tag.content);
			if (!slice(tag.attributes) && !content) return;
			/** @type {Record<string, string | boolean>} */
			const attributes = {};
			for (const { name, value } of tag.list) attributes[slice(name)] = slice(value) || true;
			const processed = await run({ content, attributes, markup, filename });
			if (!processed) return;
			if (processed.dependencies) dependencies.push(...processed.dependencies);
			return processed.map || processed.code !== content ? processed : undefined;
		})
	);

	// all texts go over as one, so that nothing in them has to be escaped
	let texts = '';
	const add = (/** @type {string} */ text) => {
		const start = texts.length;
		texts += `${text}\n`;
		return [start, start + text.length];
	};
	const replies = results.map((/** @type {Processed | undefined} */ processed) => {
		if (!processed) return null;
		const attributes = write_attributes(processed.attributes);
		return {
			code: add(processed.code),
			attributes: attributes === undefined ? undefined : add(attributes),
			map: processed.map ? to_json(processed.map) : undefined
		};
	});
	const { code, map, notes } = call('runes_preprocess_replace', [markup, name, JSON.stringify({ file, replies }), texts]);
	for (const { index, message } of notes) {
		const { code } = /** @type {Processed} */ (results[index]);
		const start = code.length < 100 ? code : `${code.slice(0, 100)} [...]`;
		console.warn(`warning: ${message}. processed.code = ${JSON.stringify(start)}`);
	}
	state.source = code;
	state.maps.unshift(JSON.stringify(map));
	state.dependencies.push(...dependencies);
}

/**
 * Runs preprocessors over the source of a component, one after the other.
 * @param {string} source
 * @param {any} preprocessor a group of preprocessors, or a list of groups
 * @param {{ filename?: string }} [options]
 */
export async function preprocess(source, preprocessor, options) {
	const filename = options?.filename || preprocessor.filename;
	/** @type {State} */
	const state = {
		source,
		filename,
		// maps name the component by the last part of its path
		file: filename == null ? null : filename.split(/[/\\]/).pop(),
		maps: [],
		dependencies: []
	};
	for (const { markup, script, style } of preprocessor ? [preprocessor].flat() : []) {
		if (markup) await process_markup(state, markup);
		if (script) await process_tags(state, 'script', script);
		if (style) await process_tags(state, 'style', style);
	}
	const { maps, file } = state;
	return {
		code: state.source,
		dependencies: [...new Set(state.dependencies)],
		map: maps.length > 0 ? preprocessor_map(call('runes_preprocess_map', [`{"file":${JSON.stringify(file)},"maps":[${maps}]}`])) : null,
		toString: () => state.source
	};
}
