// The JavaScript side of a component with Blood: it calls the program and reads its answers. The code
// that lowering makes uses this, and `pkg/bridge` is the other side of the format.

/** Tags of values, as in `pkg/bridge/src/out.blood`. */
const UNDEFINED = 0, FALSE = 1, TRUE = 2, INT = 3, FLOAT = 4, TEXT = 5, LIST = 6, OBJECT = 7, BIG_INT = 8, BIG_UINT = 9, ROWS = 10, PROBLEM = 255;
/** In the width of rows: the first value is the key. */
const KEYED = 0x80000000;

/** Why Blood stops, by the number it leaves. */
const TRAPS = {
	1: 'a number got too big for its type',
	2: 'division by zero',
	3: 'a shift by too many bits',
	4: 'an index is out of range',
	5: 'a `requires` condition does not hold',
	6: 'an `ensures` condition does not hold',
	7: 'out of memory',
	9: 'an assertion failed',
	17: 'a value was read after it was taken',
	18: 'a value was used after it was freed',
	20: 'a value changed while something looked at it'
};

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** One instance of the WebAssembly module, which all instances of the component share. */
class Machine {
	/**
	 * @param {WebAssembly.Module} module
	 * @param {string} name
	 * @param {WebAssembly.Module} [shared]
	 */
	constructor(module, name, shared) {
		this.name = name;
		// each program has its own instance of what components share, so that one that stops doesn't stop the others
		const base = shared && new WebAssembly.Instance(shared, {}).exports;
		const own = new WebAssembly.Instance(module, base ? { '': base } : {}).exports;
		this.wasm = /** @type {any} */ ({ ...base, ...own });
		this.wasm.__wasm_call_ctors?.();
		/** @type {Error | undefined} */
		this.stopped = undefined;
		// where answers go, and where values for the program go
		this.target = this.#allocate((this.size = 1 << 12));
		this.input = this.#allocate((this.room = 1 << 10));
		this.look();
	}

	#allocate(size) {
		const at = this.wasm.blood_alloc(size, 16) >>> 0;
		if (at === 0) throw new RangeError(`${this.name}: out of memory`);
		return at;
	}

	/** Growing the memory leaves old views empty. */
	look() {
		if (this.bytes?.buffer === this.wasm.memory.buffer) return;
		this.bytes = new Uint8Array(this.wasm.memory.buffer);
		this.view = new DataView(this.wasm.memory.buffer);
	}

	grow(size) {
		this.wasm.blood_free(this.target, this.size);
		this.target = this.#allocate((this.size = size * 2));
	}

	/** @param {Uint8Array} bytes */
	put(bytes) {
		if (bytes.length > this.room) {
			this.wasm.blood_free(this.input, this.room);
			this.input = this.#allocate((this.room = bytes.length * 2));
			this.look();
		}
		this.bytes.set(bytes, this.input);
	}

	/** Runs a call into the program. After a trap nobody knows what the memory holds, so nothing calls it again. */
	call(job) {
		if (this.stopped) throw this.stopped;
		try {
			return job(this.wasm);
		} catch (error) {
			let reason = 'it stopped unexpectedly';
			if (error instanceof RangeError) reason = 'it calls itself too often';
			else if (this.wasm.__blood_last_trap_ptr) {
				const code = new Uint8Array(this.wasm.memory.buffer)[this.wasm.__blood_last_trap_ptr() >>> 0];
				reason = TRAPS[code] ?? reason;
			}
			throw (this.stopped = new Error(`The Blood code of ${this.name} stopped: ${reason}`, { cause: error }));
		}
	}
}

/** The program of a component. */
export class Program {
	#module;
	#shared;
	/** @type {Machine | undefined} */
	#machine;

	/**
	 * @param {WebAssembly.Module} module
	 * @param {string} name
	 * @param {WebAssembly.Module} [shared] what the module imports from
	 */
	constructor(module, name, shared) {
		this.#module = module;
		this.#shared = shared;
		this.name = name;
	}

	/** Components that are made after a trap get a new one. */
	machine() {
		if (!this.#machine || this.#machine.stopped) this.#machine = new Machine(this.#module, this.name, this.#shared);
		return this.#machine;
	}
}

/** @type {Map<string, Promise<WebAssembly.Module>>} */
const known = new Map();

/** @param {string} url @param {string} name */
async function fetch_module(url, name) {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`The program of ${name} could not be loaded: ${response.status} ${url}`);
	// not `compileStreaming`, which fails on servers that don't know the type of the file
	return WebAssembly.compile(await response.arrayBuffer());
}

/** Loads what components share once. After an error the next component tries again. */
function shared_module(url, name) {
	let module = known.get(url);
	if (!module) {
		known.set(url, (module = fetch_module(url, name)));
		module.catch(() => known.delete(url));
	}
	return module;
}

/**
 * Loads the program of a component in the browser.
 * @param {string} url
 * @param {string} name
 * @param {string} [shared] the URL of what the components of the app share
 */
export async function load(url, name, shared) {
	const [module, base] = await Promise.all([fetch_module(url, name), shared ? shared_module(shared, name) : undefined]);
	return new Program(module, name, base);
}

/** A module in base64. @param {string} text */
const decode = (text) => new WebAssembly.Module(Uint8Array.from(atob(text), (byte) => byte.charCodeAt(0)));

/**
 * What the components of an app share, for servers. A single one shares nothing. The bundler sees something else than
 * an empty text here, so it must not know what this function does with it.
 * @param {string} text
 */
export const embedded_shared = (text) => (text.length > 0 ? decode(text) : undefined);

/**
 * The same for servers, which have the program in their JavaScript.
 * @param {string} text the module as base64
 * @param {string} name
 * @param {WebAssembly.Module} [shared]
 */
export function embedded(text, name, shared) {
	return new Program(decode(text), name, shared);
}

/** @type {Writer | undefined} */
let spare;

/**
 * The places of rows, and then values. The next call overwrites the result.
 * @param {Handle[]} [rows]
 * @param {any[]} [values]
 */
function write(rows, values) {
	// a getter in a value can lead back here, so nobody else has this writer until it is done
	const writer = spare ?? new Writer();
	spare = undefined;
	writer.size = 0;
	if (rows) for (const row of rows) writer.word(row.index);
	if (values) for (const value of values) writer.value(value);
	// a big list doesn't keep its memory
	if (writer.bytes.length <= 65536) spare = writer;
	return writer.done();
}

function is_same(a, b) {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

/** Collects values for the program. */
class Writer {
	bytes = new Uint8Array(256);
	view = new DataView(this.bytes.buffer);
	size = 0;

	#room(count) {
		if (this.size + count <= this.bytes.length) return;
		const bytes = new Uint8Array((this.size + count) * 2);
		bytes.set(this.bytes.subarray(0, this.size));
		this.bytes = bytes;
		this.view = new DataView(bytes.buffer);
	}

	byte(value) {
		this.#room(1);
		this.bytes[this.size++] = value;
	}

	word(value) {
		this.#room(4);
		this.view.setUint32(this.size, value, true);
		this.size += 4;
	}

	text(value) {
		const { length } = value;
		this.#room(4 + length * 3);
		const start = this.size + 4;
		// the encoder takes long to get going, and most texts are names and labels
		if (length < 48) {
			let i = 0;
			for (; i < length; i++) {
				const code = value.charCodeAt(i);
				if (code > 127) break;
				this.bytes[start + i] = code;
			}
			if (i === length) {
				this.word(length);
				this.size += length;
				return;
			}
		}
		const { written } = encoder.encodeInto(value, this.bytes.subarray(start));
		this.word(written);
		this.size += written;
	}

	value(value) {
		switch (typeof value) {
			case 'number':
				if ((value | 0) === value && !Object.is(value, -0)) {
					this.byte(INT);
					return this.word(value);
				}
				this.byte(FLOAT);
				this.#room(8);
				this.view.setFloat64(this.size, value, true);
				this.size += 8;
				return;
			case 'string':
				this.byte(TEXT);
				return this.text(value);
			case 'boolean':
				return this.byte(value ? TRUE : FALSE);
			case 'bigint': {
				if (value < -(2n ** 63n) || value >= 2n ** 64n) return this.byte(PROBLEM);
				const is_signed = value < 2n ** 63n;
				this.byte(is_signed ? BIG_INT : BIG_UINT);
				this.#room(8);
				this.view.setBigUint64(this.size, BigInt.asUintN(64, value), true);
				this.size += 8;
				return;
			}
			case 'object': {
				if (value === null) return this.byte(UNDEFINED);
				if (Array.isArray(value)) {
					this.byte(LIST);
					this.word(value.length);
					for (let i = 0; i < value.length; i++) this.value(value[i]);
					return;
				}
				const keys = Object.keys(value);
				this.byte(OBJECT);
				this.word(keys.length);
				for (const key of keys) {
					this.text(key);
					this.value(value[key]);
				}
				return;
			}
			case 'undefined':
				return this.byte(UNDEFINED);
			default:
				// a function or symbol has no type in Blood, so whatever asks for it says that it's wrong
				this.byte(PROBLEM);
		}
	}

	done() {
		return this.bytes.subarray(0, this.size);
	}
}

/** An `{#each}`, and what its last answer was. */
class List {
	/** @type {any[][]} */
	array = [];
	version = -1;
	stamp = 0;

	constructor(root, which, rows, values) {
		/** @type {List} */
		this.root = root ?? this;
		this.which = which;
		this.rows = rows;
		this.values = values;
	}
}

/**
 * Where a row is in its list, for handlers: they need the place it has now, not when it was made.
 * @typedef {{ list: List, index: number, stamp: number }} Handle
 */

/**
 * Makes the program's part of a component.
 * @param {Program} program
 * @param {{
 *   destroy: (done: () => void) => void,
 *   untrack: <T>(job: () => T) => T,
 *   props?: () => any[],
 *   sync?: () => void,
 *   changed?: (low: number, high: number, count: number) => void,
 *   outside?: Record<number, [name: string, get: () => Function]>
 * }} options
 */
export function start(program, options) {
	const instance = new Instance(program, options);
	options.destroy(() => instance.drop());
	return instance;
}

// A component that failed while it was made is never destroyed.
const forgotten = new FinalizationRegistry(({ machine, low, high }) => {
	if (!machine.stopped) machine.wasm.component_drop(low, high);
});

class Instance {
	/** The event that a handler runs for. @type {any} */
	event;

	#machine;
	#options;
	#low;
	#high;
	#is_dropped = false;
	/** Counts changes, to know which lists are out of date. */
	#version = 0;
	#count = 0;
	/** @type {(Uint8Array | undefined)[]} */
	#last = [];
	/** @type {number[]} */
	#prop_counts = [];
	/** @type {Map<number, List>} */
	#lists = new Map();
	/** @type {Map<number, WeakMap<Handle, List>>} */
	#row_lists = new Map();

	// where the answer is being read
	#at = 0;
	#text = '';
	#text_at = 0;

	constructor(program, options) {
		this.#options = options;
		const machine = (this.#machine = program.machine());
		const props = options.untrack(() => options.props?.() ?? []);
		const input = write(undefined, props);
		machine.put(input);
		const handle = BigInt.asUintN(64, machine.call((wasm) => wasm.component_create(machine.input, input.length, machine.target, machine.size)));
		machine.look();
		if (handle === 0n) {
			this.#open(machine.size);
			throw this.#problem();
		}
		this.#low = Number(handle & 0xffffffffn);
		this.#high = Number(handle >> 32n);
		forgotten.register(this, { machine, low: this.#low, high: this.#high }, this);
	}

	drop() {
		if (this.#is_dropped) return;
		this.#is_dropped = true;
		forgotten.unregister(this);
		if (!this.#machine.stopped) this.#machine.call((wasm) => wasm.component_drop(this.#low, this.#high));
	}

	/**
	 * Passes a prop on if it changed. The result is another number then.
	 * @param {number} which
	 * @param {any} value
	 */
	prop(which, value) {
		const bytes = write(undefined, [value]);
		const last = this.#last[which];
		if (this.#is_dropped || (last && is_same(last, bytes))) return this.#prop_counts[which];
		const size = this.#ask('component_set', which, bytes);
		if (size > 0) {
			this.#open(size);
			throw this.#problem(value);
		}
		this.#last[which] = bytes.slice();
		this.#version++;
		return (this.#prop_counts[which] = ++this.#count);
	}

	/**
	 * The value of an expression.
	 * @param {number} which
	 * @param {Handle[]} [rows]
	 * @param {any[]} [values]
	 */
	value(which, rows, values) {
		if (this.#is_dropped || (rows && !this.#find(rows))) return undefined;
		this.#open(this.#ask('component_value', which, this.#input(rows, values)));
		return this.#read();
	}

	/**
	 * The rows of an `{#each}`. Those that didn't change are the same arrays as before, and so is the list.
	 * @param {number} which
	 * @param {Handle[]} [rows]
	 * @param {any[]} [values]
	 */
	rows(which, rows, values) {
		if (this.#is_dropped || (rows && !this.#find(rows))) return [];
		let list;
		if (values) {
			list = new List(undefined, which, rows, values);
		} else if (rows) {
			const known = this.#row_lists.get(which) ?? new WeakMap();
			this.#row_lists.set(which, known);
			const row = rows[rows.length - 1];
			list = known.get(row) ?? new List(undefined, which, rows);
			known.set(row, list);
		} else {
			list = this.#lists.get(which) ?? new List(undefined, which);
			this.#lists.set(which, list);
		}
		if (list.version !== this.#version) this.#refresh(list);
		return list.array;
	}

	/**
	 * Runs a handler or an effect.
	 * @param {number} which
	 * @param {Handle[]} [rows]
	 * @param {any[]} [values]
	 * @param {any} [event]
	 */
	run(which, rows, values, event) {
		this.#run(which, rows, values, event);
	}

	/**
	 * Takes a value from an element. What a number can't hold, such as an empty input, leaves it as it was.
	 * @param {number} which
	 * @param {Handle[]} rows
	 * @param {any[]} values
	 */
	bind(which, rows, values) {
		const value = values[values.length - 1];
		this.#run(which, rows, values, undefined, value == null || typeof value === 'number');
	}

	#run(which, rows, values, event, can_fail = false) {
		const { untrack, sync, changed, outside } = this.#options;
		if (this.#is_dropped) return;
		if (sync) untrack(sync);
		// The row is gone, and something still had its handler.
		if (rows && !this.#find(rows)) return;
		this.#open(this.#ask('component_run', which, this.#input(rows, values)));
		const { bytes, view } = this.#machine;
		if (bytes[this.#at] === PROBLEM && this.#is_problem) {
			if (can_fail) return;
			throw this.#problem();
		}
		const low = view.getUint32(this.#at, true);
		const high = view.getUint32(this.#at + 4, true);
		const count = view.getUint32(this.#at + 8, true);
		this.#at += 12;
		// These can run Blood again, so they are all read before the first one.
		const calls = [];
		for (let i = 0; i < count; i++) {
			const id = this.#word();
			const values = [];
			for (let left = this.#word(); left > 0; left--) values.push(this.#read());
			calls.push([id, values]);
		}
		// A variable without a signal can change too.
		this.#version++;
		if (low | high) changed?.(low, high, ++this.#count);
		if (count === 0) return;
		const before = this.event;
		this.event = event;
		try {
			untrack(() => {
				for (const [id, values] of calls) {
					const [name, get] = /** @type {any} */ (outside)[id];
					const target = get();
					if (typeof target !== 'function') throw new TypeError(`${this.#machine.name}: \`${name}\` is not a function`);
					target(...values);
				}
			});
		} finally {
			this.event = before;
		}
	}

	/** Brings the places of rows up to date. Gives `false` if one of the rows is gone. */
	#find(rows) {
		for (const row of rows) {
			const { root } = row.list;
			if (root.version !== this.#version) {
				if (root.rows && !this.#find(root.rows)) return false;
				this.#refresh(root);
			}
			if (row.index < 0) return false;
		}
		return true;
	}

	/** @param {List} list */
	#refresh(list) {
		this.#open(this.#ask('component_value', list.which, this.#input(list.rows, list.values)));
		if (this.#machine.bytes[this.#at] !== ROWS) throw this.#problem();
		this.#at++;
		this.#read_rows(list);
		list.version = this.#version;
	}

	/** The places of rows, and then values. */
	#input(rows, values) {
		if (!rows && !values) return undefined;
		return write(rows, values);
	}

	/** Calls the program, and gives the size of the answer. */
	#ask(name, which, input) {
		const machine = this.#machine;
		if (input) machine.put(input);
		const size =
			machine.call((wasm) => wasm[name](this.#low, this.#high, which, input ? machine.input : 0, input ? input.length : 0, machine.target, machine.size)) >>> 0;
		if (size > machine.size) {
			machine.grow(size);
			machine.call((wasm) => wasm.component_again(this.#low, this.#high, name === 'component_run' ? 1 : 0, machine.target, machine.size));
		}
		machine.look();
		return size;
	}

	/** A run has two words in front of everything, which can look like a tag. */
	#is_problem = false;

	#open(size) {
		const { target, bytes, view } = this.#machine;
		const middle = view.getUint32(target, true);
		this.#at = target + 4;
		this.#text = size > middle ? read_text(bytes, target + middle, target + size) : '';
		this.#text_at = 0;
		// a problem is a tag and the length of its text
		this.#is_problem = middle === 9 && bytes[this.#at] === PROBLEM;
	}

	/** @param {any[]} got the value that is wrong, if there is one */
	#problem(...got) {
		this.#at++;
		const want = this.#take_text();
		let actual = '';
		if (got.length > 0) {
			const value = got[0];
			const shown = typeof value === 'string' ? JSON.stringify(value) : typeof value === 'object' && value !== null ? 'an object' : typeof value === 'function' ? 'a function' : String(value);
			actual = `, and got ${Array.isArray(value) ? 'a list' : shown}`;
		}
		return new TypeError(`${this.#machine.name} expected ${want}${actual}`);
	}

	#word() {
		this.#at += 4;
		return this.#machine.view.getUint32(this.#at - 4, true);
	}

	#take_text() {
		const length = this.#word();
		this.#text_at += length;
		return this.#text.slice(this.#text_at - length, this.#text_at);
	}

	#read() {
		const { bytes, view } = this.#machine;
		switch (bytes[this.#at++]) {
			case UNDEFINED:
				return undefined;
			case FALSE:
				return false;
			case TRUE:
				return true;
			case INT:
				this.#at += 4;
				return view.getInt32(this.#at - 4, true);
			case FLOAT:
				this.#at += 8;
				return view.getFloat64(this.#at - 8, true);
			case TEXT:
				return this.#take_text();
			case LIST: {
				const list = [];
				for (let left = this.#word(); left > 0; left--) list.push(this.#read());
				return list;
			}
			case OBJECT: {
				/** @type {Record<string, any>} */
				const object = {};
				for (let left = this.#word(); left > 0; left--) {
					const key = this.#take_text();
					object[key] = this.#read();
				}
				return object;
			}
			case BIG_INT:
				this.#at += 8;
				return view.getBigInt64(this.#at - 8, true);
			case BIG_UINT:
				this.#at += 8;
				return view.getBigUint64(this.#at - 8, true);
			case PROBLEM:
				this.#at--;
				throw this.#problem();
			default:
				throw new Error(`${this.#machine.name}: the program and its JavaScript are from different versions`);
		}
	}

	/** @param {List} list */
	#read_rows(list) {
		const count = this.#word();
		const word = this.#word();
		const is_keyed = (word & KEYED) !== 0;
		const width = word & ~KEYED;
		const before = list.array;
		const stamp = ++list.stamp;
		/** @type {any[][]} */
		const array = new Array(count);
		/** @type {Map<any, any[]> | undefined} */
		let known;
		let is_same = count === before.length;
		for (let i = 0; i < count; i++) {
			let old = before[i];
			const row = new Array(width + 1);
			let first = 1;
			if (is_keyed) {
				const key = this.#read();
				// a tuple is a new object each time
				row[1] = typeof key === 'object' && key !== null ? JSON.stringify(key) : key;
				first = 2;
				if (old === undefined || old[1] !== row[1]) {
					known ??= new Map(before.map((row) => [row[1], row]));
					old = known.get(row[1]);
				}
				// two rows with the same key, which Svelte reports
				if (old !== undefined && old[0].stamp === stamp) old = undefined;
			}
			/** @type {Handle} */
			const handle = old === undefined ? { list, index: i, stamp } : old[0];
			let is_same_row = old !== undefined;
			for (let slot = first; slot <= width; slot++) {
				let value;
				if (this.#machine.bytes[this.#at] === ROWS) {
					this.#at++;
					const inner = old?.[slot] === undefined ? new List(list.root, list.which) : old[slot].list;
					this.#read_rows(inner);
					value = inner.array;
					value.list = inner;
				} else value = this.#read();
				if (is_same_row && !Object.is(value, old[slot])) is_same_row = false;
				row[slot] = value;
			}
			handle.index = i;
			handle.stamp = stamp;
			row[0] = handle;
			array[i] = is_same_row ? old : row;
			if (array[i] !== before[i]) is_same = false;
		}
		if (is_same) return;
		for (const row of before) if (row[0].stamp !== stamp) row[0].index = -1;
		list.array = array;
	}
}

/** Decoding has a cost for each call, which is more than that of a few characters. */
function read_text(bytes, from, to) {
	if (to - from > 24) return decoder.decode(bytes.subarray(from, to));
	let text = '';
	for (let i = from; i < to; i++) {
		if (bytes[i] >= 0x80) return decoder.decode(bytes.subarray(from, to));
		text += String.fromCharCode(bytes[i]);
	}
	return text;
}
