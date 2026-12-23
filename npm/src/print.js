import { call } from './compiler.js';
import { option_error } from './diagnostics.js';
import { js_map } from './source-map.js';

// Hands a tree to Blood, which prints it. The tree goes over as numbers and texts instead of JSON:
// it can be deeper than JSON parsers allow, and it can have the same node in several places.
// `pkg/format/src/tree.blood` reads this.

/** Stands for an offset that a node doesn't have. */
const NOWHERE = -(2 ** 31);

/** The numbers of the fields that Blood reads. @type {Map<string, number> | undefined} */
let fields;

/** Numbers, with the texts that some of them point to. */
class Pack {
	/** @type {number[]} */
	words = [];
	/** @type {Map<string, number>} */
	#texts = new Map();

	/** @param {string} value */
	text(value) {
		let index = this.#texts.get(value);
		if (index === undefined) this.#texts.set(value, (index = this.#texts.size));
		return index;
	}

	/** @returns {[Uint8Array, string]} */
	finish() {
		const texts = [...this.#texts.keys()];
		const words = new Int32Array(1 + texts.length + this.words.length);
		words[0] = texts.length;
		words.set(texts.map((text) => text.length), 1);
		words.set(this.words, 1 + texts.length);
		return [new Uint8Array(words.buffer), texts.join('\n')];
	}
}

/**
 * Packs what can be reached from `root`. The place of a node in `nodes`, from 1, is its number.
 * @param {any} root
 */
function pack(root) {
	fields ??= new Map(call('runes_print_fields', []).map((/** @type {string} */ name, /** @type {number} */ i) => [name, i]));
	const packed = new Pack();
	const { words } = packed;
	const nodes = [root];
	const numbers = new Map([[root, 1]]);

	const offset = (/** @type {unknown} */ value) => words.push(Number.isInteger(value) ? /** @type {number} */ (value) : NOWHERE);

	const add = (/** @type {any} */ value, in_list = false) => {
		if (value === null || value === undefined) {
			words.push(0);
		} else if (typeof value === 'boolean') {
			words.push(value ? 1 : 2);
		} else if (typeof value === 'string') {
			words.push(3, packed.text(value));
		} else if (typeof value === 'bigint') {
			words.push(5, packed.text(String(value)));
		} else if (Array.isArray(value)) {
			// no list of a tree has lists in it
			if (in_list) return words.push(0);
			words.push(7, value.length);
			// not with `forEach`, which leaves out holes
			for (const item of value) add(item, true);
		} else if (typeof value === 'object' && Object.prototype.toString.call(value) !== '[object RegExp]') {
			let number = numbers.get(value);
			if (number === undefined) {
				numbers.set(value, (number = nodes.push(value)));
			}
			words.push(6, number);
		} else {
			words.push(4, packed.text(String(value)));
		}
	};

	words.push(0);
	// grows while it goes on
	for (const node of nodes) {
		words.push(packed.text(typeof node.type === 'string' ? node.type : ''));
		offset(node.start);
		offset(node.end);
		const { loc } = node;
		if (loc?.start && loc.end) {
			words.push(1);
			for (const place of [loc.start, loc.end]) {
				offset(place.line);
				offset(place.column);
			}
		} else {
			words.push(0);
		}
		const count = words.push(0) - 1;
		for (const name in node) {
			const field = /** @type {Map<string, number>} */ (fields).get(name);
			const value = field === undefined ? undefined : node[name];
			// for decorators, it matters whether the key is there
			if ((value === undefined && name !== 'decorators') || typeof value === 'function') continue;
			words[count] += 1;
			words.push(/** @type {number} */ (field));
			add(value);
		}
	}
	words[0] = nodes.length;
	return { packed: packed.finish(), nodes };
}

/**
 * Asks the user's functions for the comments around each node.
 * @param {number[]} visits
 * @param {any[]} nodes
 * @param {any} options
 */
function ask(visits, nodes, options) {
	const packed = new Pack();
	const { words } = packed;
	/** @type {any[]} */
	const open = [];
	words.push(visits.length / 4);
	for (let i = 0; i < visits.length; i += 4) {
		const [number, copy, from, to] = visits.slice(i, i + 4);
		let comments;
		if (number > 0) {
			let node = nodes[number - 1];
			// Svelte changes some nodes before it prints them, and then the functions get those
			if (copy === 1) node = { ...node, definite: true };
			if (copy === 2) node = { ...node, raw: node.raw.replaceAll('"', '&quot;') };
			if (copy === 3) node = { ...node, raw: node.raw?.slice(from, to) };
			open.push(node);
			comments = options.getLeadingComments?.(node);
		} else {
			comments = options.getTrailingComments?.(open.pop());
		}
		comments ||= [];
		words.push(comments.length);
		for (const { type, value } of comments) words.push(type === 'Line' ? 1 : 0, packed.text(value));
	}
	return packed.finish();
}

/** @param {{ stopped?: { message: string, code?: string } }} result */
function check({ stopped }) {
	if (stopped?.code) throw option_error(stopped.code, stopped.message, undefined);
	if (stopped) throw new Error(stopped.message);
}

/**
 * Turns a tree of `parse` with `modern: true`, or a node in one, back into source.
 * @param {any} ast
 * @param {{ indent?: string, getLeadingComments?: (node: any) => any[] | undefined, getTrailingComments?: (node: any) => any[] | undefined }} [options]
 */
export function print(ast, options) {
	options ??= {};
	const { packed, nodes } = pack(ast);
	const indent = options.indent ?? '\t';
	/** @type {[Uint8Array | string, string]} */
	let added = ['', ''];
	if (options.getLeadingComments || options.getTrailingComments) {
		const asked = call('runes_print', [...packed, indent, 1, ...added]);
		added = ask(asked.visits, nodes, options);
		check(asked);
	}
	const result = call('runes_print', [...packed, indent, 0, ...added]);
	check(result);
	/** @type {ReturnType<typeof js_map> | undefined} */
	let map;
	return {
		/** @type {string} */
		code: result.code,
		// few need the map
		get map() {
			return (map ??= js_map({ names: [], sources: [null], mappings: result.mappings }, null));
		}
	};
}
