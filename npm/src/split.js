// Splits one linked WebAssembly module into a shared module and a small one for each component. Only the
// Vite plugin uses it, when it builds an app.
//
// A function goes into the shared module if three components can reach it, and an eighth of all. The others
// are in the module of each component that reaches them, a few of them twice: a page with one component
// should not load what only two others need. What is called through the table is always shared, because
// who calls it can't be seen. So shared code never needs a component's module.

const [TYPE, IMPORT, FUNCTION, TABLE, MEMORY, GLOBAL, EXPORT, START, ELEMENT, CODE, , DATA_COUNT] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const [A_FUNCTION, A_TABLE, A_MEMORY, A_GLOBAL] = [0, 1, 2, 3];

class Reader {
	at;
	/** @param {Uint8Array} bytes */
	constructor(bytes, at = 0) {
		this.bytes = bytes;
		this.at = at;
	}
	byte() {
		return this.bytes[this.at++];
	}
	/** An unsigned number of up to 32 bits. */
	number() {
		let value = 0;
		for (let shift = 0; ; shift += 7) {
			const byte = this.byte();
			value += (byte & 127) * 2 ** shift;
			if (byte < 128) return value;
		}
	}
	/** Goes past a number, which can be signed and of any size. */
	skip() {
		while (this.byte() >= 128);
	}
	take(size) {
		return this.bytes.subarray(this.at, (this.at += size));
	}
	name() {
		return new TextDecoder().decode(this.take(this.number()));
	}
	/** @template T @param {() => T} read @returns {T[]} */
	list(read) {
		return Array.from({ length: this.number() }, read);
	}
	/** The bytes that `move` goes past. */
	span(move) {
		const start = this.at;
		move();
		return this.bytes.subarray(start, this.at);
	}
}

/** @param {number} value */
function number(value) {
	const bytes = [];
	do {
		const rest = Math.floor(value / 128);
		bytes.push((value % 128) | (rest > 0 ? 128 : 0));
		value = rest;
	} while (value > 0);
	return bytes;
}

const name = (/** @type {string} */ text) => {
	const bytes = Buffer.from(text);
	return [...number(bytes.length), ...bytes];
};
const list = (/** @type {Iterable<number>[]} */ items) => Buffer.concat([Buffer.from(number(items.length)), ...items.map((item) => Buffer.from(/** @type {any} */ (item)))]);
const section = (/** @type {number} */ id, /** @type {Uint8Array} */ content) => Buffer.concat([Buffer.from([id, ...number(content.length)]), content]);
const HEADER = Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);

/**
 * Goes through the code of a function and calls `found` for each number that names something in the module.
 * An instruction that isn't known is an error, because after it nothing can be read with certainty.
 * @param {Reader} code
 * @param {number} end
 * @param {(kind: 'function' | 'type' | 'global' | 'table' | 'segment', index: number, start: number, end: number) => void} found
 */
function walk(code, end, found) {
	const index = (kind) => {
		const start = code.at;
		const value = code.number();
		found(kind, value, start, code.at);
	};
	const memory = () => {
		if (code.number() >= 64) throw new Error('more than one memory');
		code.skip();
	};
	while (code.at < end) {
		const op = code.byte();
		if (op === 0x02 || op === 0x03 || op === 0x04) {
			// the type of a block: nothing, one value, or the index of a type
			if ((code.bytes[code.at] & 0xc0) === 0x40) code.at++;
			else index('type');
		} else if (op === 0x0c || op === 0x0d || (op >= 0x20 && op <= 0x22)) code.skip();
		else if (op === 0x0e) {
			for (let count = code.number(); count >= 0; count--) code.skip();
		} else if (op === 0x10 || op === 0x12 || op === 0xd2) index('function');
		else if (op === 0x11 || op === 0x13) {
			index('type');
			index('table');
		} else if (op === 0x1c) code.list(() => code.byte());
		else if (op === 0x23 || op === 0x24) index('global');
		else if (op === 0x25 || op === 0x26) index('table');
		else if (op >= 0x28 && op <= 0x3e) memory();
		else if (op === 0x3f || op === 0x40 || op === 0x41 || op === 0x42 || op === 0xd0) code.skip();
		else if (op === 0x43) code.at += 4;
		else if (op === 0x44) code.at += 8;
		else if (op === 0xfc) {
			const more = code.number();
			if (more <= 7) continue;
			else if (more === 8) {
				index('segment');
				code.skip();
			} else if (more === 9) index('segment');
			else if (more === 10) code.at += 2;
			else if (more === 11) code.at += 1;
			else if (more >= 15 && more <= 17) index('table');
			else throw new Error(`instruction 0xfc ${more}`);
		} else if (op === 0xfd) {
			const more = code.number();
			if (more <= 11 || more === 92 || more === 93) memory();
			else if (more === 12 || more === 13) code.at += 16;
			else if (more >= 21 && more <= 34) code.at += 1;
			else if (more >= 84 && more <= 91) {
				memory();
				code.at += 1;
			} else if (more > 275) throw new Error(`instruction 0xfd ${more}`);
		} else if (!(op <= 0x01 || op === 0x05 || op === 0x0b || op === 0x0f || op === 0x1a || op === 0x1b || (op >= 0x45 && op <= 0xc4) || op === 0xd1)) {
			throw new Error(`instruction 0x${op.toString(16)}`);
		}
	}
}

/** @param {Uint8Array} bytes */
function read(bytes) {
	const reader = new Reader(bytes, 8);
	/** @type {Map<number, Uint8Array>} */
	const sections = new Map();
	while (reader.at < bytes.length) {
		const id = reader.byte();
		const content = reader.take(reader.number());
		if (id !== 0) sections.set(id, content);
	}
	const items = (/** @type {number} */ id, /** @type {(from: Reader) => any} */ one) => {
		const content = sections.get(id);
		if (!content) return [];
		const from = new Reader(content);
		return from.list(() => one(from));
	};
	if (sections.has(IMPORT)) throw new Error('imports');
	const types = items(TYPE, (from) =>
		from.span(() => {
			if (from.byte() !== 0x60) throw new Error('a type that is not a function');
			from.list(() => from.byte());
			from.list(() => from.byte());
		})
	);
	const limits = (/** @type {Reader} */ from) => {
		const has_maximum = from.byte() & 1;
		from.skip();
		if (has_maximum) from.skip();
	};
	const globals = items(GLOBAL, (from) => {
		const type = from.take(2);
		walk_constant(from);
		return type;
	});
	const tables = items(TABLE, (from) =>
		from.span(() => {
			from.byte();
			limits(from);
		})
	);
	const memories = items(MEMORY, (from) => from.span(() => limits(from)));
	if (memories.length !== 1) throw new Error(`${memories.length} memories`);
	const functions = items(FUNCTION, (from) => from.number()).map((type) => ({ type, body: new Uint8Array(), uses: /** @type {{ kind: string, index: number, start: number, end: number }[]} */ ([]) }));
	items(CODE, (from) => from.take(from.number())).forEach((body, i) => {
		const code = new Reader(body);
		code.list(() => {
			code.skip();
			code.byte();
		});
		const uses = functions[i].uses;
		walk(code, body.length, (kind, index, start, end) => uses.push({ kind, index, start, end }));
		functions[i].body = body;
	});
	const elements = items(ELEMENT, (from) => {
		if (from.number() !== 0) throw new Error('a kind of element segment');
		walk_constant(from);
		return from.list(() => from.number());
	}).flat();
	const exports = items(EXPORT, (from) => ({ name: from.name(), kind: from.byte(), index: from.number() }));
	const start = sections.has(START) ? [new Reader(/** @type {Uint8Array} */ (sections.get(START))).number()] : [];
	return { sections, types, globals, tables, memory: memories[0], functions, elements, exports, start };
}

/** Goes past a constant expression with one number. @param {Reader} from */
function walk_constant(from) {
	const op = from.byte();
	if (op !== 0x41 && op !== 0x42) throw new Error('a constant that is not an integer');
	from.skip();
	if (from.byte() !== 0x0b) throw new Error('a constant with several instructions');
}

/**
 * @param {Uint8Array} bytes a module without imports
 * @param {string[]} names of the components. The export `NAME_x` becomes `component_x` in the module of NAME
 * @returns {{ shared: Uint8Array, parts: Map<string, Uint8Array> }}
 */
export function split(bytes, names) {
	const module = read(bytes);
	const { functions } = module;
	/** All that is reached from some functions, and they themselves. */
	const reach = (/** @type {number[]} */ from) => {
		const reached = new Set(from);
		for (const next of reached) for (const { kind, index } of functions[next].uses) if (kind === 'function') reached.add(index);
		return reached;
	};
	// a segment of data is only there in the module that has it
	const roots = functions.flatMap(({ uses }, i) => (uses.some(({ kind }) => kind === 'segment') ? [i] : []));
	roots.push(...module.elements, ...module.start);
	/** @type {{ name: string, index: number }[][]} */
	const exports = names.map(() => []);
	const kept = module.exports.filter(({ name, kind, index }) => {
		const owner = kind === A_FUNCTION ? names.findIndex((own) => name.startsWith(`${own}_`)) : -1;
		if (owner >= 0) exports[owner].push({ name: `component_${name.slice(names[owner].length + 1)}`, index });
		else if (kind === A_FUNCTION) roots.push(index);
		return owner < 0;
	});
	const reached = exports.map((own) => reach(own.map(({ index }) => index)));
	const least = Math.max(Math.min(names.length, 3), Math.ceil(names.length / 8));
	const is_shared = reach(roots);
	functions.forEach((_, i) => reached.filter((own) => own.has(i)).length >= least && is_shared.add(i));

	/** What the components need from the shared module, by its short name there. @type {Map<string, { kind: number, index: number }>} */
	const given = new Map([['m', { kind: A_MEMORY, index: 0 }]]);
	const parts = names.map((_, owner) => part(module, [...reached[owner]].filter((i) => !is_shared.has(i)).sort((a, b) => a - b), exports[owner], given));

	const own = [...is_shared].sort((a, b) => a - b);
	const places = new Map(own.map((index, i) => [index, i]));
	const place = (/** @type {string} */ kind, /** @type {number} */ index) => (kind === 'function' ? /** @type {number} */ (places.get(index)) : index);
	const shared = [HEADER];
	const copy = (/** @type {number} */ id) => module.sections.has(id) && shared.push(section(id, /** @type {Uint8Array} */ (module.sections.get(id))));
	copy(TYPE);
	shared.push(section(FUNCTION, list(own.map((i) => number(functions[i].type)))));
	for (const id of [TABLE, MEMORY, GLOBAL]) copy(id);
	const all = [...kept, ...[...given].map(([name, { kind, index }]) => ({ name, kind, index }))];
	shared.push(section(EXPORT, list(all.map((item) => [...name(item.name), item.kind, ...number(item.kind === A_FUNCTION ? place('function', item.index) : item.index)]))));
	if (module.start.length > 0) shared.push(section(START, Buffer.from(number(place('function', module.start[0])))));
	const elements = module.sections.get(ELEMENT);
	if (elements) {
		const from = new Reader(elements);
		const segments = from.list(() => {
			from.number();
			const offset = from.span(() => walk_constant(from));
			return Buffer.concat([Buffer.from([0]), offset, list(from.list(() => number(place('function', from.number()))))]);
		});
		shared.push(section(ELEMENT, list(segments)));
	}
	copy(DATA_COUNT);
	shared.push(section(CODE, list(own.map((i) => body(functions[i], place)))));
	copy(11);
	return { shared: Buffer.concat(shared), parts: new Map(names.map((name, i) => [name, parts[i]])) };
}

/** The code of a function with its new numbers. */
function body({ body, uses }, place) {
	const pieces = [];
	let at = 0;
	for (const { kind, index, start, end } of uses) {
		const next = place(kind, index);
		if (next === index) continue;
		pieces.push(body.subarray(at, start), Buffer.from(number(next)));
		at = end;
	}
	pieces.push(body.subarray(at));
	const code = Buffer.concat(pieces);
	return Buffer.concat([Buffer.from(number(code.length)), code]);
}

/** The module of one component. */
function part(module, own, exports, given) {
	const { functions, types, globals, tables, memory } = module;
	const is_own = new Set(own);
	const maps = { function: new Map(), type: new Map(), global: new Map(), table: new Map() };
	const add = (/** @type {keyof typeof maps} */ kind, /** @type {number} */ index) => {
		if (!maps[kind].has(index)) maps[kind].set(index, maps[kind].size);
		return maps[kind].get(index);
	};
	const imports = [];
	const need = (kind, index, letter, type) => {
		given.set(`${letter}${index.toString(36)}`, { kind, index });
		imports.push([...name(''), ...name(`${letter}${index.toString(36)}`), kind, ...type]);
	};
	// imported functions come first in the numbering
	const uses = [...own.flatMap((i) => functions[i].uses), ...exports.map(({ index }) => ({ kind: 'function', index }))];
	for (const { kind, index } of uses) {
		if (kind === 'function' && !is_own.has(index) && !maps.function.has(index)) {
			add('function', index);
			need(A_FUNCTION, index, 'f', number(add('type', functions[index].type)));
		} else if (kind === 'global' && !maps.global.has(index)) {
			add('global', index);
			need(A_GLOBAL, index, 'g', globals[index]);
		} else if (kind === 'table' && !maps.table.has(index)) {
			add('table', index);
			need(A_TABLE, index, 't', tables[index]);
		} else if (kind === 'type') add('type', index);
	}
	imports.push([...name(''), ...name('m'), A_MEMORY, ...memory]);
	for (const index of own) {
		add('function', index);
		add('type', functions[index].type);
	}
	const place = (/** @type {keyof typeof maps} */ kind, /** @type {number} */ index) => maps[kind].get(index);
	return Buffer.concat([
		HEADER,
		section(TYPE, list([...maps.type.keys()].map((index) => types[index]))),
		section(IMPORT, list(imports)),
		section(FUNCTION, list(own.map((index) => number(place('type', functions[index].type))))),
		section(EXPORT, list(exports.map((item) => [...name(item.name), A_FUNCTION, ...number(place('function', item.index))]))),
		section(CODE, list(own.map((index) => body(functions[index], place))))
	]);
}
