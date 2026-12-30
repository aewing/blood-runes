// Whether two components with Blood are the same program, for renames: another name inside of Blood code must not change
// what the program does. Both are built, and the WebAssembly of the two is compared.
//
// A name leaves traces that don't matter. Blood makes hashes of the names of types and functions, and orders functions by
// them. So functions are paired, from the exports and through each call, and each pair has to have the same
// instructions. Numbers can only differ if they are such hashes, or places in the table of functions. A name that a text
// shows is a difference in the data, or in a number that has its letters. The only texts that may change are our own messages
// that a value from JavaScript has the wrong type, because they say the names of that value and of its type.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LETTERS = 'qxzjvkwy';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const load = (file) => import(pathToFileURL(path.join(root, file)).href);

class Reader {
	constructor(bytes, at = 0, end = bytes.length) {
		Object.assign(this, { bytes, at, end });
	}
	byte() {
		return this.bytes[this.at++];
	}
	/** A number with a variable length, as a BigInt if it is signed. */
	unsigned() {
		let [result, factor] = [0, 1];
		for (;;) {
			const byte = this.byte();
			result += (byte & 127) * factor;
			if (byte < 128) return result;
			factor *= 128;
		}
	}
	signed() {
		let [result, shift] = [0n, 0n];
		for (;;) {
			const byte = this.byte();
			result |= BigInt(byte & 127) << shift;
			shift += 7n;
			if (byte < 128) return byte & 64 ? result - (1n << shift) : result;
		}
	}
	take(length) {
		return this.bytes.subarray(this.at, (this.at += length));
	}
	list(read) {
		return Array.from({ length: this.unsigned() }, read);
	}
}

const MEMORY = 'memory';
/** An instruction: what it is, and what differs with the order of functions or with hashes. */
function instruction(r) {
	const op = r.byte();
	const start = r.at;
	const plain = () => `${op.toString(16)} ${Buffer.from(r.bytes.subarray(start, r.at)).toString('hex')}`;
	const memory = () => (r.unsigned(), r.unsigned(), MEMORY);
	if (op === 0x10 || op === 0x12 || op === 0xd2) return { code: `call ${op}`, callee: r.unsigned() };
	if (op === 0x41) return { code: 'i32.const', number: BigInt.asUintN(32, r.signed()), size: 4 };
	if (op === 0x42) return { code: 'i64.const', number: BigInt.asUintN(64, r.signed()), size: 8 };
	if (op >= 0x02 && op <= 0x04) r.signed();
	else if (op === 0x0e) r.list(() => r.unsigned()), r.unsigned();
	else if (op === 0x11) r.unsigned(), r.unsigned();
	else if (op === 0x1c) r.list(() => r.byte());
	else if (op === 0x0c || op === 0x0d || (op >= 0x20 && op <= 0x26)) r.unsigned();
	else if (op >= 0x28 && op <= 0x3e) memory();
	else if (op === 0x3f || op === 0x40) r.byte();
	else if (op === 0x43) r.take(4);
	else if (op === 0x44) r.take(8);
	else if (op === 0xd0) r.signed();
	else if (op === 0xfc) {
		const kind = r.unsigned();
		if ([8, 10, 12, 14].includes(kind)) r.unsigned(), r.unsigned();
		else if (kind >= 9) r.unsigned();
	} else if (op === 0xfd) {
		const kind = r.unsigned();
		if (kind === 12) return { code: 'v128.const', number: BigInt(`0x${Buffer.from([...r.take(16)].reverse()).toString('hex')}`), size: 16 };
		if (kind <= 11 || kind === 92 || kind === 93) memory();
		else if (kind === 13) r.take(16);
		else if (kind >= 21 && kind <= 34) r.byte();
		else if (kind >= 84 && kind <= 91) memory(), r.byte();
	} else if (!(op <= 0x01 || op === 0x05 || op === 0x0b || op === 0x0f || op === 0x1a || op === 0x1b || (op >= 0x45 && op <= 0xc4) || op === 0xd1)) throw new Error(`the instruction ${op.toString(16)} isn't known`);
	return { code: plain() };
}

function read(bytes) {
	const r = new Reader(bytes, 8);
	const module = { imports: 0, exports: new Map(), table: new Map(), types: [], functions: [], rest: new Map() };
	while (r.at < r.end) {
		const id = r.byte();
		const length = r.unsigned();
		const s = new Reader(bytes, r.at, r.at + length);
		r.at += length;
		if (id === 0) continue;
		if (id === 2) {
			module.rest.set('imports', Buffer.from(bytes.subarray(s.at, s.end)).toString('hex'));
			s.list(() => {
				for (let i = 0; i < 2; i++) s.take(s.unsigned());
				const kind = s.byte();
				if (kind === 0) module.imports++, s.unsigned();
				else if (kind === 3) s.take(2);
				else {
					if (kind === 1) s.byte();
					if (s.byte() & 1) s.unsigned();
					s.unsigned();
				}
			});
		} else if (id === 3) module.types = s.list(() => s.unsigned());
		else if (id === 7) {
			s.list(() => {
				const name = Buffer.from(s.take(s.unsigned())).toString();
				module.exports.set(name, [s.byte(), s.unsigned()]);
			});
		} else if (id === 9) {
			s.list(() => {
				if (s.unsigned() !== 0) throw new Error('this kind of table is not known');
				s.byte();
				const start = Number(s.signed());
				s.byte();
				s.list(() => s.unsigned()).forEach((callee, i) => module.table.set(start + i, callee));
			});
		} else if (id === 10) {
			module.functions = s.list(() => {
				const size = s.unsigned();
				const f = new Reader(bytes, s.at, s.at + size);
				s.at += size;
				const locals = f.list(() => `${f.unsigned()}x${f.byte()}`).join();
				const code = [];
				while (f.at < f.end) code.push(instruction(f));
				return { locals, code };
			});
		} else module.rest.set(id, Buffer.from(bytes.subarray(s.at, s.end)).toString('hex'));
	}
	return module;
}

const letters = (number, size) => {
	const bytes = Buffer.alloc(size);
	for (let i = 0; i < size; i++) bytes[i] = Number((number >> BigInt(8 * i)) & 255n);
	return bytes.toString('latin1').replace(/\0+$/, '');
};

/** The first difference between two modules that isn't only a trace of a name, or nothing. `names` are the old and the new one. */
export function difference(first, second, names) {
	const [a, b] = [read(first), read(second)];
	for (const key of new Set([...a.rest.keys(), ...b.rest.keys()])) if (a.rest.get(key) !== b.rest.get(key)) return key === 11 ? 'the texts and other data differ' : `section ${key} differs`;
	if (a.functions.length !== b.functions.length) return `${a.functions.length} functions, and then ${b.functions.length}`;
	const [there, back] = [new Map(), new Map()];
	const [hashes, hashes_back] = [new Map(), new Map()];
	const queue = [];
	const pair = (x, y) => {
		if (there.has(x) || back.has(y)) return there.get(x) === y;
		there.set(x, y);
		back.set(y, x);
		if (x < a.imports || y < b.imports) return x === y;
		queue.push([x, y]);
		return true;
	};
	const shows = (number, size, name) => letters(number, size).length > 1 && (name.includes(letters(number, size)) || letters(number, size).includes(name));
	const alike = (x, y) => {
		if (x.number === y.number) return true;
		if (a.table.has(Number(x.number)) && b.table.has(Number(y.number))) return pair(a.table.get(Number(x.number)), b.table.get(Number(y.number)));
		// A hash is a large number, and always the same one for a name.
		if (x.number < 1n << 20n || y.number < 1n << 20n || shows(x.number, x.size, names[0]) || shows(y.number, y.size, names[1])) return false;
		if (hashes.has(x.number) || hashes_back.has(y.number)) return hashes.get(x.number) === y.number;
		hashes.set(x.number, y.number);
		hashes_back.set(y.number, x.number);
		return true;
	};
	for (const [name, [kind, index]] of a.exports) {
		const other = b.exports.get(name);
		if (!other || other[0] !== kind || (kind === 0 ? !pair(index, other[1]) : index !== other[1])) return `the export ${name} is another one`;
	}
	for (let next; (next = queue.pop()); ) {
		const [x, y] = [a.functions[next[0] - a.imports], b.functions[next[1] - b.imports]];
		if (a.types[next[0] - a.imports] !== b.types[next[1] - b.imports] || x.locals !== y.locals || x.code.length !== y.code.length) return `function ${next[0]} has another form`;
		for (const [i, one] of x.code.entries()) {
			const two = y.code[i];
			if (one.code !== two.code || (one.callee !== undefined && !pair(one.callee, two.callee)) || (one.number !== undefined && !alike(one, two))) return `function ${next[0]}, instruction ${i}: ${one.code} ${one.number ?? one.callee ?? ''} and ${two.code} ${two.number ?? two.callee ?? ''}`;
		}
	}
}

/** Builds components with Blood. Each builder has a folder of its own, and builds one after the other. */
export async function builder(folder) {
	const [{ Builder }, { compile }, { units }] = await Promise.all(['npm/src/programs.js', 'npm/src/index.js', 'npm/src/units.js'].map(load));
	// The compiler only keeps the programs if the plugin is there.
	units.has_plugin = true;
	fs.mkdirSync(folder, { recursive: true });
	const programs = new Builder({ folder });
	return async (source) => {
		const { blood } = compile(source, { filename: 'Same.svelte', generate: 'client', warningFilter: () => false });
		const unit = units.list.get(blood.name);
		// "expected `price` to be i64" and "expected a `Note` with `id`" say the name of a value or a type, and have to say the
		// new one. Not `id`, because a field that JavaScript uses can't have another name.
		const code = unit.code.replace(/(?<=want: "`)\w+(?=` to be \$want")|(?<=want: "(?:the name of )?a `)\w+(?=`)/g, (name) => 'x'.repeat(name.length));
		return { code: blood.code, bytes: fs.readFileSync(await programs.build({ ...unit, code })) };
	};
}

/** The text after some edits, with `now` where they have `before`. */
function edited(source, edits, before, now) {
	const lines = [0];
	for (let i = 0; i < source.length; i++) if (source[i] === '\n') lines.push(i + 1);
	const offset = ({ line, character }) => lines[line] + character;
	let result = source;
	for (const { range, newText } of [...edits].sort((a, b) => offset(b.range.start) - offset(a.range.start))) result = result.slice(0, offset(range.start)) + newText.replace(new RegExp(`(?<!\\w)${before}(?!\\w)`, 'g'), now) + result.slice(offset(range.end));
	return result;
}

/** Words that aren't in a text, with the length and the first letter's case of another one. */
function* unused(source, length, is_upper) {
	for (let i = 0, found = 0; found < 5 && i < 2000; i++) {
		let word = '';
		for (let left = i * 7919 + 13; word.length < length; left = Math.floor(left / LETTERS.length) + i) word += LETTERS[left % LETTERS.length];
		if (is_upper) word = word[0].toUpperCase() + word.slice(1);
		if (new RegExp(`\\b${word}\\b`).test(source)) continue;
		found++;
		yield word;
	}
}

/**
 * What is wrong with the edits that give `old` the name `name`, or nothing. First they get names that nothing else has,
 * as long as the old one, because errors at runtime say in which column they are. If the places are the right ones, it is
 * the same program with one of these. Then the name itself has to give the same as another one of its length.
 */
export async function judge_program(build, source, edits, old, name) {
	const built = async (text) => {
		try {
			return await build(text);
		} catch (error) {
			return { problem: error.message.split('\n')[0] };
		}
	};
	const compare = async (first, length, word) => {
		let problem = 'there was no unused word';
		for (const fresh of unused(source + name, length, /^[A-Z]/.test(name))) {
			const other = await built(edited(source, edits, name, fresh));
			problem = other.problem ? `it doesn't build with \`${fresh}\`: ${other.problem}` : difference(first.bytes, other.bytes, [word, fresh]);
			if (!problem || other.problem) break;
		}
		return problem;
	};
	const before = await built(source);
	if (before.problem) return `it didn't build before: ${before.problem}`;
	const problem = await compare(before, old.length, old);
	if (problem) return problem;
	const after = await built(edited(source, edits, name, name));
	if (after.problem) return `it doesn't build: ${after.problem}`;
	// A name that the component didn't have is as good as the ones above.
	if (new RegExp(`\\b${name}\\b`).test(source)) return compare(after, name.length, name);
}
