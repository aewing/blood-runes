// Writes the names of the methods of Blood's own types that components use, by whether they change what
// they are called on, to pkg/blood/src/methods.blood. Run it again after an upgrade of Blood.
// usage: node tools/methods.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const types = ['Vec', 'Map', 'Set', 'OrderedMap', 'VecDeque', 'BitSet', 'Option', 'Result', 'str', 'bytes.Bytes', 'slice', 'text', 'time', 'rand'];
const signatures = execFileSync('blood', ['map', '--sig', 'std'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const changing = new Set();
const reading = new Set();
for (const [, type, name, first] of signatures.matchAll(/pub fn (?:std\.)?([\w.]+)\.(\w+)(?:<[^(]*>)?\(\s*((?:mut |move )?\w*)/g)) {
	if (!types.includes(type)) continue;
	(first.startsWith('mut ') ? changing : reading).add(name);
}
// `m.get(k)` reads whatever some other type does with that name
const always_reading = ['len', 'get', 'get_view', 'contains', 'is_empty', 'clone', 'find', 'slice', 'map', 'filter', 'fold', 'any', 'all'];
for (const name of always_reading) changing.delete(name);
// A name that does both, such as `replace` of a text and of a `Vec`, is in neither list.
for (const name of reading) if (changing.delete(name)) reading.delete(name);
// methods that every type or number has
for (const name of ['clone', 'to_owned', 'eq', 'cmp', 'abs', 'min', 'max', 'to_vec', 'len', ...['u8', 'u16', 'u32', 'u64', 'i8', 'i16', 'i32', 'i64', 'f32', 'f64'].map((type) => `to_${type}`)]) reading.add(name);

const list = (name, names) => `priv const ${name}: [str; ${names.size}] = [\n${[...names].sort().map((name) => `  "${name}",\n`).join('')}]\n`;
writeFileSync(
	new URL('../pkg/blood/src/methods.blood', import.meta.url),
	`namespace runes.blood\n\n// Written by tools/methods.mjs.\n\n${list('CHANGING_METHODS', changing)}\n${list('READING_METHODS', reading)}`
);
console.log(`${changing.size} methods that change something, ${reading.size} that don't`);
