// Renames every name in small random projects, whose components use each other in random ways: only with Blood, only
// with TypeScript or both, and through paths, aliases, `index.ts`, `import * as` or another package.
//
// The projects come from a model that knows for each name what it stands for: a prop, a field of values that go from
// one component to another, a variable. So it also knows what has to have the new name afterwards, whatever file
// it is in. The test reads that from the edited text. It shares no code with the server, and a rename that forgets a
// place, or changes a place too many, is wrong even if nothing reports an error. `runes check` and Blood confirm
// that each project is right before, and that some of the results are.
//
// Few words are used for everything, so that different things often have the same name. Many projects also have uses that
// nobody can follow: props in objects, wrappers with `...rest`, components in lists, classes, comments with types. Those
// can only be refused. The test says how often that happens, because a server that refuses everything is never wrong.
//
// With --render, some renames of each project are built with Vite, and the pages have to look the same before and after.
//
// usage: node tests/rename-random.mjs [--seed 1] [--rounds 10] [--render] [--keep] [--verbose] [--all]. Needs out/runes, Blood, and `npm ci --prefix
// tests/check --ignore-scripts`. With --keep, a project with a wrong rename stays in tests/check/.random-N.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const runes = process.env.RUNES ?? path.join(root, 'out/runes');
const option = (name, fallback) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback);
const first = option('--seed', 1);
const rounds = option('--rounds', 10);
const renders = process.argv.includes('--render');
const keep = process.argv.includes('--keep');
const asks_all = process.argv.includes('--all');
const verbose = process.argv.includes('--verbose');

// Chance

function chance(seed) {
	let state = seed * 2654435761;
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const below = (n) => Math.floor(next() * n);
	return { next, below, pick: (list) => list[below(list.length)], maybe: (share) => next() < share };
}

// The model

const WORDS = ['size', 'name', 'id', 'item', 'value', 'title', 'label', 'end', 'key', 'kind', 'count', 'next'];
const TYPES = ['Item', 'Entry', 'Part', 'Shape', 'Record'];

/** Something with a name. `also` are things that can have the new name as well, such as what a file calls an import. */
const thing = (name, what) => ({ name, what, also: [] });
/** Two names that always have to be the same, like the fields of two structs when a value goes from one to the other. */
const root_of = (one) => (one.same ? root_of(one.same) : one);
const link = (a, b) => {
	const [first, second] = [root_of(a), root_of(b)];
	if (first !== second) second.same = first;
};
/** A place with names: how it is written if they are the same, and if not. */
const place = (things, ways) => ({ things, ways });
const plain = (one) => place([one], [(a) => a]);
const attribute = (prop, value) => place([prop, value], [(a) => `{${a}}`, (a, b) => `${a}={${b}}`]);
const binding = (prop, value) => place([prop, value], [(a) => `bind:${a}`, (a, b) => `bind:${a}={${b}}`]);
const pair = (key, value) => place([key, value], [(a) => a, (a, b) => `${a}: ${b}`]);
const alias = (outer, inner) => place([outer, inner], [(a) => a, (a, b) => `${a} as ${b}`]);
/** Code that has variables of its own is made anew for each place. */
const made = (code) => (typeof code === 'function' ? code() : code);
/** Text with places in it. */
const text = (strings, ...parts) => strings.flatMap((string, i) => (i ? [parts[i - 1], string] : [string])).flat(9).map((part) => (part?.what ? plain(part) : part));
const join = (list, between) => list.flatMap((part, i) => (i ? [between, part] : [part]));
const lines = (list) => list.filter(Boolean).flatMap((part) => ['\t', part, '\n']);

const write = ({ things, ways }) => (ways.length > 1 && things[0].name !== things[1].name ? ways[1] : ways[0])(...things.map((one) => one.name));

/** The text of a file, and where its places are. */
function render(parts, ending) {
	let source = '';
	const places = [];
	for (const part of parts.flat(9)) {
		const written = typeof part === 'string' ? part.replaceAll('\n', ending) : write(part);
		if (typeof part !== 'string') places.push({ ...part, start: source.length, end: source.length + written.length });
		source += written;
	}
	return { source, places };
}

/** The names in a place after a rename, or nothing if it isn't one of the ways to write it. */
function read({ things, ways }, written) {
	for (const way of ways) {
		const pattern = way('@1', '@2').replace(/[{}()|]/g, '\\$&').replace('@1', '(\\w+)').replace('@2', '(\\w+)');
		const match = new RegExp(`^${pattern}$`).exec(written);
		if (match) return things.length === 1 ? [match[1]] : [match[1], match[2] ?? match[1]];
	}
}

/** A random project. */
function make(seed) {
	const { pick, maybe, below } = chance(seed);
	const mode = pick(['blood', 'blood', 'mixed', 'mixed', 'mixed', 'typescript']);
	const files = new Map();
	/** Names that are new in a scope. */
	const names = (words) => {
		const used = new Set();
		return (from = words) => {
			const free = from.filter((word) => !used.has(word));
			const word = free.length ? pick(free) : `${pick(from)}${used.size}`;
			used.add(word);
			return word;
		};
	};

	// The values that go around: a type with two fields. Each component with Blood has a struct of its own for them.
	const shapes = [0, 1].map(() => {
		const name = names(WORDS);
		return { number: thing(name(), 'field'), string: thing(name(), 'field'), type: thing(`${pick(TYPES)}${files.size}${below(9)}`, 'type'), is_local: false };
	});
	shapes[1].type.name = shapes[1].type.name === shapes[0].type.name ? 'Other' : shapes[1].type.name;

	// A few words that go around as well, which are an enum in Blood
	const way = { type: thing('Way', 'type'), up: thing('Up', 'word'), down: thing(pick(['Down', 'None', 'Less']), 'word') };

	// Scripts
	const tools = [];
	{
		const name = names(WORDS);
		for (const shape of shapes) tools.push({ is_type: true, one: shape.type, parts: text`export interface ${shape.type} {\n\t${shape.number}: number;\n\t${shape.string}: string;\n}\n` });
		for (const shape of shapes) {
			const [fn, parameter] = [thing(name(['save', 'show', 'keep', 'send', ...WORDS]), 'export'), thing(pick(WORDS), 'variable')];
			tools.push({ one: fn, shape, parts: text`export function ${fn}(${parameter}: ${shape.type}) {\n\treturn ${parameter}.${shape.number};\n}\n` });
		}
		for (const shape of shapes) {
			const [fn, parameter] = [thing(name(['mark', 'show', 'keep', ...WORDS]), 'export'), thing(name(), 'variable')];
			tools.push({ one: fn, action: shape, parts: text`export function ${fn}(node: Element, ${parameter}: ${shape.type}) {\n\tnode.id = ${parameter}.${shape.string};\n}\n` });
		}
		tools.push({ is_type: true, one: way.type, parts: text`export type ${way.type} = '${way.up}' | '${way.down}';\n` });
		const total = thing(name(['total', ...WORDS]), 'export');
		tools.push({ one: total, parts: text`export const ${total} = 1;\n` });
	}
	files.set('src/lib/tools.ts', tools.flatMap((tool) => tool.parts));

	const components = [];
	/** What a component can import. The paths of the project don't exist in the package. */
	const known = (component) => components.filter((other) => !component.in_package || other.in_package);
	const connect = (a, b) => {
		link(a.number, b.number);
		link(a.string, b.string);
	};
	const barrel = [];
	const has_star = maybe(0.6);
	const total = 3 + below(4);
	for (let index = 0; index < total; index++) {
		const is_blood = mode === 'blood' || (mode === 'mixed' && (index === 0 || maybe(0.55)));
		const in_package = index < 2 && maybe(0.25);
		const file = in_package ? `packages/ui/C${index}.svelte` : pick([`src/lib/C${index}.svelte`, `src/C${index}.svelte`, `src/lib/deep/C${index}.svelte`]);
		const component = { index, is_blood, file, in_package, props: [], own: new Map() };
		// Each component with Blood has fields of its own, which others have to follow only if values go there.
		for (const shape of shapes) component.own.set(shape, is_blood ? { number: thing(shape.number.name, 'field'), string: thing(shape.string.name, 'field') } : shape);
		component.way = is_blood ? { up: thing(way.up.name, 'word'), down: thing(way.down.name, 'word') } : way;
		const name = names(WORDS);
		const kinds = ['number', 'string', 'shape', 'shape', 'list', 'callback', 'snippet', 'way'];
		// The first one takes only simple values, for the uses that nobody can follow.
		component.is_simple = index === 0 || maybe(0.2);
		for (let i = 0, count = 1 + below(4); i < count; i++) component.props.push({ kind: pick(component.is_simple ? ['number', 'string'] : kinds), shape: pick(shapes), key: thing(name(), 'prop'), is_bindable: false });
		for (const prop of component.props) prop.is_bindable = prop.kind === 'number' && maybe(0.4);
		files.set(file, compose(component));
		components.push(component);
		if (!in_package && maybe(0.7)) {
			component.exported = thing(`${pick(['Card', 'Row', 'Tile', 'Box'])}${index}`, 'export');
			const relative = `./${path.posix.relative('src/lib', file)}`;
			barrel.push(text`export { default as ${component.exported} } from '${relative}';\n`);
		}
	}
	if (has_star) barrel.push("export * from './tools';\n");
	files.set('src/lib/index.ts', barrel.flat().length ? barrel.flat() : ['export {};\n']);

	/** The imports of a component, and how it can call what it imports. */
	function importer(component, name) {
		const list = [];
		const folder = path.posix.dirname(component.file);
		const direct = (file) => {
			const relative = path.posix.relative(folder, file);
			return relative.startsWith('.') ? relative : `./${relative}`;
		};
		const quote = component.is_blood ? pick(["'", '"']) : "'";
		const stars = new Map();
		const star = (from) => {
			if (!stars.has(from)) {
				stars.set(from, thing(name(['ui', 'tools', 'all', 'lib']), 'variable'));
				list.push(text`import * as ${stars.get(from)} from ${quote}${from}${quote}`);
			}
			return stars.get(from);
		};
		const upper = names(['Card', 'Row', 'Tile', 'Panel', 'Cell']);
		const taken = new Set();
		const from_index = component.in_package ? undefined : pick(['$lib', direct('src/lib/index')]);
		const from_tools = component.in_package ? undefined : pick(['$lib/tools', direct('src/lib/tools'), 'parts/tools']);
		return {
			list,
			/** The tag of another component. */
			component(other) {
				if (other.exported && from_index && maybe(0.6)) {
					if (maybe(0.4)) return text`${star(from_index)}.${other.exported}`;
					const is_same = maybe(0.6) && !taken.has(other.exported.name);
					const local = thing(is_same ? other.exported.name : upper(), 'variable');
					taken.add(local.name);
					other.exported.also.push(local);
					list.push(text`import { ${alias(other.exported, local)} } from ${quote}${from_index}${quote}`);
					return text`${local}`;
				}
				const local = thing(upper(), 'variable');
				const source = other.in_package ? (component.in_package ? direct(other.file) : `@acme/ui/${path.posix.basename(other.file)}`) : !component.in_package && other.file.startsWith('src/lib/') && maybe(0.5) ? other.file.replace('src/lib/', pick(['$lib/', 'parts/'])) : direct(other.file);
				list.push(text`import ${local} from ${quote}${source}${quote}`);
				return text`${local}`;
			},
			/** What calls something of tools.ts. */
			tool({ one }) {
				const from = has_star && maybe(0.4) ? from_index : from_tools;
				if (maybe(0.3)) return text`${star(from)}.${one}`;
				const local = maybe(0.6) && !list.used?.has(one.name) ? thing(name([one.name]), 'variable') : thing(name(['save', 'show', 'keep', 'send', ...WORDS]), 'variable');
				one.also.push(local);
				list.push(text`import { ${alias(one, local)} } from ${quote}${from}${quote}`);
				return text`${local}`;
			},
			type(one) {
				const local = thing(one.name, 'variable');
				one.also.push(local);
				list.push(text`import type { ${alias(one, local)} } from ${quote}${component.in_package ? '../../src/lib/tools' : from_tools}${quote}`);
				return local;
			}
		};
	}

	/** Shows the simple props, so that a page tells if one is lost, and something that isn't ASCII. */
	function show(component, values) {
		return ['<!-- é😀 --><i>', `${component.index}:`, values.slice(0, component.props.length).filter(({ kind }) => kind === 'number' || kind === 'string').map(({ one }) => text` {${one}}`), '</i>\n'];
	}

	function compose(component) {
		return component.is_blood ? with_blood(component) : with_typescript(component);
	}

	/** The props that a component passes, for some values that it has. */
	function pass(prop, values, { arrow, snippet, extra }) {
		if (prop.kind === 'callback') return arrow(prop);
		if (prop.kind === 'snippet') return snippet(prop);
		const choices = values.filter((value) => value.kind === prop.kind && (!value.shape || value.shape === prop.shape));
		const special = extra(prop);
		if (!choices.length || (special.length && maybe(0.5))) return special.length ? { attribute: text`${prop.key}={${made(pick(special))}}` } : undefined;
		const value = pick(choices);
		if (prop.is_bindable && value.is_state && maybe(0.6)) return { attribute: [binding(prop.key, value.one)] };
		return { attribute: [maybe(0.5) || value.one.name === prop.key.name ? attribute(prop.key, value.one) : place([prop.key, value.one], [(a, b) => `${a}={${b}}`, (a, b) => `${a}={${b}}`])] };
	}

	function children(component, tag_of, values, ways) {
		const list = [];
		for (const other of known(component)) {
			if (!component.is_app && !maybe(0.6)) continue;
			const passed = other.props.map((prop) => [prop, pass(prop, values, ways)]).filter(([, value]) => value);
			// Without a prop that has to be there, this would be an error.
			if (passed.length < other.props.filter((prop) => prop.kind !== 'snippet').length) continue;
			for (const [prop] of passed) {
				if (prop.kind === 'way') for (const word of ['up', 'down']) link(other.way[word], component.way[word]);
				else if (!['number', 'string'].includes(prop.kind)) connect(other.own.get(prop.shape), component.own.get(prop.shape));
			}
			const tag = tag_of(other);
			const attributes = passed.filter(([, value]) => value.attribute).map(([, value]) => [' ', value.attribute]);
			const inside = passed.filter(([, value]) => value.inside).map(([, value]) => value.inside);
			list.push(inside.length ? [text`<${tag}${attributes}>`, inside, text`</${tag}>\n`] : [text`<${tag}${attributes} />\n`]);
		}
		return list;
	}

	function with_blood(component) {
		const name = names(WORDS);
		const type = names(TYPES);
		const own = (shape) => component.own.get(shape);
		const imports = importer(component, name);
		const values = [];
		// A struct for each kind of value, with the fields that others have as well
		const structs = new Map(shapes.map((shape) => [shape, thing(type(), 'variable')]));
		const used = new Set();
		const struct = (shape) => (used.add(shape), structs.get(shape));
		let has_way = false;
		const way_type = thing(type(['Way', 'Kind']), 'variable');
		const types = { number: () => ['i64'], string: () => ['str'], way: () => ((has_way = true), text`${way_type}`), shape: (s) => [plain(struct(s))], list: (s) => text`Vec<${struct(s)}>`, callback: (s) => text`(${struct(s)}) -> ()`, snippet: (s) => text`Option<Snippet<[${struct(s)}]>>` };
		const body = [];
		if (component.props.length) {
			const pattern = component.props.map((prop) => {
				const one = maybe(0.6) ? thing(name([prop.key.name]), 'variable') : thing(name(), 'variable');
				values.push({ kind: prop.kind, shape: ['number', 'string', 'way'].includes(prop.kind) ? undefined : prop.shape, one, is_state: prop.is_bindable });
				return [pair(prop.key, one), prop.is_bindable ? ' = $bindable(0)' : ''];
			});
			body.push(text`let { ${join(pattern, ', ')} }: { ${join(component.props.map((prop) => text`${prop.key}: ${types[prop.kind](prop.shape)}`), ', ')} } = $props()`);
		}
		const number = thing(name(), 'variable');
		body.push(text`let ${number} = $state(1)`);
		values.push({ kind: 'number', one: number, is_state: true });
		const string = thing(name(), 'variable');
		body.push(text`let ${string} = $state("a")`);
		values.push({ kind: 'string', one: string, is_state: true });
		const shape = pick(shapes);
		const literal = (s) => text`${struct(s)} { ${own(s).number}: 1, ${own(s).string}: "b" }`;
		const list = thing(name(), 'variable');
		body.push(text`let ${list}: Vec<${struct(shape)}> = $state([${literal(shape)}])`);
		values.push({ kind: 'list', shape, one: list, is_state: true });
		const current = thing(name(), 'variable');
		body.push(text`let ${current}: Option<${struct(shape)}> = $state(.None)`);
		// A type that stays inside, with fields that can have the same names
		const inner = { type: thing(type(), 'variable'), a: thing(pick(WORDS), 'inner field') };
		inner.b = thing(pick(WORDS.filter((word) => word !== inner.a.name)), 'inner field');
		const kept = thing(name(), 'variable');
		body.push(text`let ${kept}: ${inner.type} = $state(${inner.type} { ${inner.a}: 1, ${inner.b}: "c" })`);
		const [fn, parameter, range, item] = [thing(name(), 'variable'), thing('one', 'variable'), thing('all', 'variable'), thing('one', 'variable')];
		body.push(text`fn ${fn}(${parameter}: ${struct(shape)}, ${range}: std.Range) -> i64 { ${parameter}.${own(shape).number} + ${kept}.${inner.a} + ${range}.end.to_i64() }`);
		/** Something with a new variable */
		const bind = (use) => use(thing('got', 'variable'));
		// Other ways to a value that is passed on, some of them without a type that is written
		const ways = [text`${list}[0]`, text`(${list}[0])`, text`${current} ?? ${list}[0]`, text`if ${number} > 1 { ${list}[0].clone() } else { ${literal(shape)} }`, literal(shape)];
		const loops = [];
		const new_name = () => thing(name(), 'variable');
		const S = own(shape);
		for (const make of [
			(box, field, held) => (body.push(text`struct ${box} { ${field}: ${struct(shape)} }`, text`let ${held}: ${box} = $state(${box} { ${field}: ${literal(shape)} })`), ways.push(text`${held}.${field}`)),
			(_, field, held, one) => (body.push(text`fn ${held}(${one}: ${struct(shape)}) -> ${struct(shape)} { ${struct(shape)} { ${S.number}: ${one}.${S.number} + 1, ..${one}.clone() } }`), ways.push(text`${held}(${list}[0])`)),
			(_, field, held) => (body.push(text`let ${held}: Vec<${struct(shape)}> = $derived(${list}.clone())`), ways.push(text`${held}[0]`), loops.push(text`${held}`)),
			(_, field, held, one) => (body.push(text`let ${held}: (${struct(shape)}, i64) = $state((${literal(shape)}, 1))`), ways.push(text`${held}.0`)),
			(_, field, held, one) => (body.push(text`fn ${struct(shape)}.${field}(${one}: ${struct(shape)}) -> ${struct(shape)} { ${one}.clone() }`), ways.push(text`${list}[0].${field}()`), loops.push(text`[${list}[0].${field}()]`)),
			(_, field, held, one) => {
				const [a, b] = [thing(pick(WORDS), 'variable'), thing('rest', 'variable')];
				body.push(text`fn ${held}(${one}: ${struct(shape)}) -> ${struct(shape)} { let ${struct(shape)} { ${pair(S.number, a)}, ${pair(S.string, b)} } = ${one}.clone(); ${struct(shape)} { ${pair(S.number, a)}, ${pair(S.string, b)} } }`);
				ways.push(text`${held}(${list}[0])`);
			},
			(box, field, held, one) => {
				const [full, empty] = [thing('Full', 'inner field'), thing('Empty', 'inner field')];
				body.push(text`enum ${box} { ${full}(${struct(shape)}), ${empty} }`, text`let ${held}: ${box} = $state(.${empty})`);
				ways.push(() => bind((one) => text`match ${held} { .${full}(${one}) => ${one}.clone(), .${empty} => ${literal(shape)} }`));
			},
			(_, field, held, one) => (body.push(text`let ${held}: Map<str, ${struct(shape)}> = $state(Map.new())`), ways.push(() => bind((one) => text`if ${held}.lookup("a") is .Some(${one}) { ${one}.clone() } else { ${list}[0].clone() }`)), loops.push(text`${held}.values()`))
		]) if (maybe(0.35)) make(thing(type(['Box', 'Holder', 'Case']), 'variable'), thing(pick(WORDS), 'inner field'), new_name(), thing('one', 'variable'));
		const calls = [];
		const actions = [];
		if (!component.in_package) {
			for (const tool of tools.filter((tool) => tool.action)) {
				if (!maybe(0.3)) continue;
				connect(tool.action, own(tool.action));
				actions.push(text`<p use:${imports.tool(tool)}={${tool.action === shape && maybe(0.7) ? made(pick(ways)) : literal(tool.action)}}>a</p>\n`);
			}
			for (const tool of tools.filter((tool) => tool.shape)) {
				if (!maybe(0.5)) continue;
				connect(tool.shape, own(tool.shape));
				const callee = imports.tool(tool);
				const send = thing(name(['go', 'run', 'act']), 'variable');
				const each = thing('one', 'variable');
				if (tool.shape === shape) body.push(pick([text`fn ${send}() { for ${each} in ${list} { ${callee}(${each}) } }`, text`fn ${send}() { let ${each} = ${list}[0].clone(); ${callee}(${each}) }`, text`fn ${send}() { ${callee}(${list}[0]) }`]));
				else body.push(text`fn ${send}() { ${callee}(${literal(tool.shape)}) }`);
				calls.push(send);
			}
		}
		const event = thing('event', 'variable');
		const template = [
			text`<input title={${kept}.${inner.b}} onkeydown={(${event}) => ${kept}.${inner.b} = ${event}.key} />\n`,
			text`{#each ${list} as ${item}}{${item}.${own(shape).string}}{${fn}(${item}, 0..2)}{/each}\n`,
			calls.map((call) => text`<button onclick={() => ${call}()}>a</button>\n`),
			actions
		];
		// What it has from others
		template.push(show(component, values));
		for (const value of values) {
			if (value.kind === 'way') template.push(text`{#if ${value.one} is .${component.way.up}}{${number}}{/if}\n`);
			if (value.kind === 'shape') template.push(text`{${value.one}.${own(value.shape).string}}\n`);
			if (value.kind === 'callback') template.push(text`<button onclick={() => ${value.one}(${literal(value.shape)})}>b</button>\n`);
			if (value.kind === 'snippet') template.push(text`{#if ${value.one}}{@render ${value.one}(${literal(value.shape)})}{/if}\n`);
		}
		template.push(
			children(component, (other) => imports.component(other), values, {
				arrow: (prop) => bind((bound) => ({ attribute: text`${prop.key}={(${bound}: ${struct(prop.shape)}) => ${number} = ${bound}.${own(prop.shape).number}}` })),
				snippet: (prop) => (maybe(0.5) && ![...values.map(({ one }) => one), kept].some((one) => one.name === prop.key.name) ? bind((bound) => ({ inside: text`{#snippet ${prop.key}(${bound}: ${struct(prop.shape)})}{${bound}.${own(prop.shape).string}}{/snippet}` })) : undefined),
				extra: (prop) => {
					if (prop.kind === 'number') return [text`${number} + 1`, text`2`, text`${kept}.${inner.a}`];
					if (prop.kind === 'string') return [text`"b"`, text`${kept}.${inner.b}`];
					if (prop.kind === 'list') return prop.shape === shape ? [bind((bound) => text`${list}.filter({ ${bound} => ${bound}.${own(shape).number} > 1 })`), text`[${literal(prop.shape)}]`] : [text`[${literal(prop.shape)}]`];
					if (prop.kind === 'way') return ((has_way = true), [text`${way_type}.${component.way.up}`, text`${way_type}.${component.way.down}`, text`if ${number} > 1 { ${way_type}.${component.way.up} } else { ${way_type}.${component.way.down} }`]);
					return prop.shape === shape ? ways : [literal(prop.shape)];
				}
			})
		);
		// The same through names that the template gives
		for (const other of known(component)) {
			const prop = other.props.find((prop) => prop.kind === 'shape' && prop.shape === shape);
			if (!prop || other.props.length > 1 || !maybe(0.7)) continue;
			connect(other.own.get(shape), own(shape));
			const tag = imports.component(other);
			const given = thing(pick(['one', prop.key.name]), 'variable');
			if (values.some(({ one }) => one.name === given.name) || [fn, kept, current].some((one) => one.name === given.name)) given.name = 'one';
			const use = text`<${tag} ${attribute(prop.key, given)} />`;
			template.push(
				pick([
					() => text`{#each ${pick([list, ...loops])} as ${given}}${use}{/each}\n`,
					() => bind((bound) => text`{#each ${list}.filter({ ${bound} => ${bound}.${own(shape).number} > 1 }) as ${given}}${use}{/each}\n`),
					() => text`{#if ${current} is .Some(${given})}${use}{/if}\n`,
					() => bind((bound) => text`{#each ${list} as ${bound}}{@const ${given} = ${bound}.clone()}${use}{/each}\n`)
				])()
			);
		}
		const declared = [...used].map((s) => text`struct ${structs.get(s)} { ${own(s).number}: i64, ${own(s).string}: str }`);
		if (has_way) declared.push(text`enum ${way_type} { ${component.way.up}, ${component.way.down} }`);
		declared.push(text`struct ${inner.type} { ${inner.a}: i64, ${inner.b}: str }`);
		return text`<script lang="blood">\n${lines([...imports.list, ...declared, ...body])}</script>\n\n${template}`;
	}

	function with_typescript(component) {
		const name = names(WORDS);
		const own = (shape) => shape;
		const imports = importer(component, name);
		const values = [];
		const structs = new Map();
		const struct = (shape) => {
			if (!structs.has(shape)) structs.set(shape, imports.type(shape.type));
			return structs.get(shape);
		};
		const snippet_type = thing('Snippet', 'package');
		let has_snippet = false;
		let way_type;
		const types = { number: () => ['number'], string: () => ['string'], way: () => [plain((way_type ??= imports.type(way.type)))], shape: (s) => [plain(struct(s))], list: (s) => text`${struct(s)}[]`, callback: (s) => text`(one: ${struct(s)}) => void`, snippet: (s) => ((has_snippet = true), text`Snippet<[${struct(s)}]>`) };
		const body = [];
		const pattern = component.props.map((prop) => {
			const one = maybe(0.6) ? thing(name([prop.key.name]), 'variable') : thing(name(), 'variable');
			values.push({ kind: prop.kind, shape: ['number', 'string', 'way'].includes(prop.kind) ? undefined : prop.shape, one, is_state: prop.is_bindable });
			return [pair(prop.key, one), prop.is_bindable ? ' = $bindable(0)' : ''];
		});
		const members = component.props.map((prop) => text`${prop.key}${prop.kind === 'snippet' || prop.is_bindable ? '?' : ''}: ${types[prop.kind](prop.shape)}`);
		if (maybe(0.5)) body.push(text`let { ${join(pattern, ', ')} }: { ${join(members, '; ')} } = $props();`);
		else body.push(text`interface Props { ${join(members, '; ')} }`, text`let { ${join(pattern, ', ')} }: Props = $props();`);
		const [number, string, list, one] = [thing(name(), 'variable'), thing(name(), 'variable'), thing(name(), 'variable'), thing(name(), 'variable')];
		const shape = pick(shapes);
		const literal = (s) => text`{ ${own(s).number}: 1, ${own(s).string}: 'b' }`;
		body.push(text`let ${number} = $state(1);`, text`let ${string} = $state('a');`, text`let ${list} = $state<${struct(shape)}[]>([${literal(shape)}]);`, text`const ${one}: ${struct(shape)} = ${literal(shape)};`);
		values.push({ kind: 'number', one: number, is_state: true }, { kind: 'string', one: string, is_state: true }, { kind: 'list', shape, one: list, is_state: true }, { kind: 'shape', shape, one });
		const inner = { a: thing(pick(WORDS), 'inner field') };
		const kept = thing(name(), 'variable');
		body.push(text`const ${kept} = { ${inner.a}: 1 };`);
		const calls = [];
		if (!component.in_package) for (const tool of tools.filter((tool) => tool.shape)) if (maybe(0.4)) calls.push(text`<button onclick={() => ${imports.tool(tool)}(${literal(tool.shape)})}>a</button>\n`);
		const item = thing('got', 'variable');
		const bind = (use) => use(thing('got', 'variable'));
		const template = [text`<p title={${string}}>{${number}}{${kept}.${inner.a}}</p>\n{#each ${list} as ${item}}{${item}.${own(shape).string}}{/each}\n`, calls];
		template.push(show(component, values));
		for (const value of values.slice(0, component.props.length)) {
			if (value.kind === 'shape') template.push(text`{${value.one}.${own(value.shape).string}}\n`);
			if (value.kind === 'callback') template.push(text`<button onclick={() => ${value.one}(${literal(value.shape)})}>b</button>\n`);
			if (value.kind === 'snippet') template.push(text`{@render ${value.one}?.(${literal(value.shape)})}\n`);
		}
		template.push(
			children(component, (other) => imports.component(other), values, {
				arrow: (prop) => bind((bound) => ({ attribute: text`${prop.key}={(${bound}) => (${number} = ${bound}.${own(prop.shape).number})}` })),
				snippet: (prop) => (maybe(0.5) && ![...values.map(({ one }) => one), kept].some((one) => one.name === prop.key.name) ? bind((bound) => ({ inside: text`{#snippet ${prop.key}(${bound})}{${bound}.${own(prop.shape).string}}{/snippet}` })) : undefined),
				extra: (prop) => (prop.kind === 'number' ? [text`${number} + 1`, text`${kept}.${inner.a}`] : prop.kind === 'string' ? [text`'b'`] : prop.kind === 'way' ? [text`'${way.up}'`, text`${number} > 1 ? '${way.up}' : '${way.down}'`, text`"${way.down}"`] : prop.kind === 'list' ? [text`[${literal(prop.shape)}]`] : [literal(prop.shape)])
			})
		);
		// Props in an object, which TypeScript doesn't connect. For components without Blood that is how it is.
		const other = known(component).find((other) => other.is_blood && other.props.every((prop) => prop.kind === 'number'));
		if (other && maybe(0.5)) {
			const props = thing(name(), 'variable');
			body.push(text`const ${props} = { ${join(other.props.map((prop) => text`${prop.key}: 1`), ', ')} };`);
			const tag = imports.component(other);
			if (maybe(0.4)) {
				const held = thing('Held', 'variable');
				body.push(text`const ${held} = ${tag};`);
				template.push(text`<${held} {...${props}} />\n`);
			} else template.push(text`<${tag} {...${props}} />\n`);
		}
		return text`<script lang="ts">\n${lines([has_snippet && "import type { Snippet } from 'svelte';", ...imports.list, ...body])}</script>\n\n${template}`;
	}

	// Uses that nobody can follow, of a component with Blood that takes simple values
	const target = components.find((one) => one.is_blood && one.is_simple);
	const tags = [];
	const extra = names(['Alpha', 'Beta', 'Gamma', 'Delta', 'Omega', 'Sigma', 'Kappa', 'Theta']);
	const script = (lang, ...code) => text`<script${lang}>\n${lines(code)}</script>\n\n`;
	const TS = ' lang="ts"';
	if (target) {
		const from_extra = `import X from '${path.posix.relative('src/extra', target.file).replace(/^(?!\.)/, './')}';`;
		const from_src = `import X from '${path.posix.relative('src', target.file).replace(/^(?!\.)/, './')}';`;
		const value = (prop) => (prop.kind === 'number' ? '7' : "'z'");
		const object = () => text`{ ${join(target.props.map((prop) => text`${prop.key}: ${value(prop)}`), ', ')} }`;
		const written = () => target.props.map((prop) => text` ${prop.key}={${value(prop)}}`);
		const add = (file, parts) => files.set(`src/extra/${file}`, parts);
		/** A component that the page shows, with what it gets. */
		const page = (code, use, lang = TS, given = '') => {
			const name = extra();
			add(`${name}.svelte`, [script(lang, ...code), use]);
			tags.push({ name, given });
		};
		const forms = [
			() => (add('defaults.ts', text`export const defaults = ${object()};\n`), page([from_extra, "import { defaults } from './defaults';"], '<X {...defaults} />\n')),
			() => (add('single.ts', target.props.map((prop) => text`export const ${prop.key} = ${value(prop)};\n`)), page([from_extra, "import * as single from './single';"], '<X {...single} />\n')),
			() => page([from_extra, 'let { ...rest }: { [key: string]: any } = $props();'], '<X {...rest as any} />\n', TS, written()),
			() => page([from_extra, 'let all = $props();'], '<X {...all} />\n', '', written()),
			() => page([from_extra, 'export let first = 1;'], '{first}<X {...$$restProps} />\n', '', written()),
			() => page([from_extra, text`const tabs: any[] = [{ view: X, props: ${object()} }];`], '{#each tabs as tab}<tab.view {...tab.props} />{/each}\n'),
			() => page([from_extra, text`const all = ${object()};`, 'const Held = X;'], '<Held {...all} />\n'),
			() => page([from_extra, "import type { Component } from 'svelte';", 'const Y: Component<any> = X;'], text`<Y${written()} />\n`),
			() => page([from_extra, "import type { ComponentProps } from 'svelte';", text`const all: ComponentProps<typeof X> = ${object()};`], '<X {...all} />\n'),
			() => page([from_extra, text`const all = $state(${object()});`], '<X {...all} />\n'),
			() => (add('all.svelte.ts', text`export const all = $state(${object()});\n`), page([from_extra, "import { all } from './all.svelte';"], '<X {...all} />\n')),
			() => add('open.ts', text`${from_extra}\nfunction open(what: any, props: Record<string, unknown>) {\n\treturn [what, props];\n}\nopen(X, ${object()});\n`),
			() => add('X.stories.ts', text`${from_extra}\nexport default { component: X, args: ${object()} };\n`),
			() => add('late.js', text`export const late = () => import('${path.posix.relative('src/extra', target.file).replace(/^(?!\.)/, './')}').then((it) => [it.default, ${object()}]);\n`),
			() => add('glob.js', text`export const all = import.meta.glob('../**/*.svelte');\nexport const props = ${object()};\n`),
			() => files.set('src/main.ts', text`import { mount as start } from 'svelte';\n${from_src}\nstart<any, any>(X, { target: document.body, props: ${object()} });\n`)
		];
		const share = mode === 'mixed' ? 0.5 : 0;
		if (maybe(share)) for (let i = 0, count = 1 + below(3); i < count; i++) forms.splice(below(forms.length), 1)[0]();
	}
	// Uses that look like those above, but give no prop
	if (mode === 'mixed' && target && maybe(0.3)) {
		const field = thing(target.props[0].key.name, 'inner field');
		const name = extra();
		files.set(`src/extra/${name}.svelte`, [script(TS, `import X from '${path.posix.relative('src/extra', target.file).replace(/^(?!\.)/, './')}';`, text`const all = { ${field}: ${target.props[0].kind === 'number' ? '5' : "'y'"} };`), text`{all.${field}}<X${target.props.map((prop, i) => (i ? text` ${prop.key}={${prop.kind === 'number' ? '5' : "'y'"}}` : text` ${prop.key}={all.${field}}`))} />\n`]);
		tags.push({ name, given: '' });
	}
	// A component without Blood that takes everything as it comes, with Blood around it
	if (mode === 'mixed' && maybe(0.3)) {
		const key = thing(pick(WORDS), 'prop');
		const [open, user] = [extra(), extra()];
		const [code, lang] = pick([['let props = $props();', ''], ['let props: Record<string, unknown> = $props();', TS], ['let { ...props }: { [key: string]: unknown } = $props();', TS]]);
		files.set(`src/extra/${open}.svelte`, [script(lang, code), text`<b>{props.${key}}</b>\n`]);
		files.set(`src/extra/${user}.svelte`, [script(' lang="blood"', `import Y from './${open}.svelte'`), text`<Y ${key}={3} /><Y ${key}={4} />\n`]);
		tags.push({ name: user, given: '' });
	}
	// Values of a struct that JavaScript has as a class or as a type in a comment
	if (mode === 'mixed' && maybe(0.4)) {
		const shape = pick(shapes);
		const own = { number: thing(shape.number.name, 'field'), string: thing(shape.string.name, 'field') };
		connect(own, shape);
		const [a, b] = [shape.number, shape.string];
		const name = extra();
		const code = pick([
			text`export class Model {\n\tconstructor() {\n\t\tthis.${a} = 1;\n\t\tthis.${b} = 'a';\n\t}\n}\n/** @param {Model} model */\nexport const store = (model) => model.${a};\n`,
			text`/**\n * @typedef {object} Model\n * @property {number} ${a}\n * @property {string} [${b}]\n */\n/** @param {Model} model */\nexport const store = (model) => model.${b};\n`
		]);
		files.set('src/extra/model.js', code);
		files.set(`src/extra/${name}.svelte`, [script(' lang="blood"', "import { store } from './model.js'", text`struct Model { ${own.number}: i64, ${own.string}: str }`, text`let one: Model = $state(Model { ${own.number}: 1, ${own.string}: "q" })`), text`<button onclick={() => store(one)}>{one.${own.string}}</button>\n`]);
		tags.push({ name, given: '' });
	}
	// The page with everything
	const app = { index: total, is_blood: false, is_app: true, file: 'src/App.svelte', props: [], own: new Map(shapes.map((shape) => [shape, shape])), way };
	const page = compose(app);
	if (tags.length) page.unshift(`<script module lang="ts">\n${tags.map(({ name }) => `\timport ${name} from './extra/${name}.svelte';\n`).join('')}</script>\n\n`);
	for (const { name, given } of tags) page.push(text`<${name}${given} />\n`);
	files.set(app.file, page);

	const ending = maybe(0.15) ? '\r\n' : '\n';
	return { seed, mode, components, files: new Map([...files].map(([file, parts]) => [file, render(parts, ending)])) };
}

// The judge

const wrong = [];
const counts = { rendered: 0, projects: 0, renamed: 0, refused: 0, nothing: 0, confirmed: 0 };
const reasons = new Map();

const position = (source, offset) => {
	const before = source.slice(0, offset);
	return { line: before.split('\n').length - 1, character: offset - before.lastIndexOf('\n') - 1 };
};
const offset_of = (source, { line, character }) => source.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character;

/** What is wrong with a rename of one of `targets`, by the names in the text that it leaves. */
function judge(project, targets, name, changes) {
	const found = new Map();
	const problems = [];
	const texts = new Map();
	for (const [file, { source, places }] of project.files) {
		const edits = (changes.get(file) ?? []).map(({ range, newText }) => ({ start: offset_of(source, range.start), end: offset_of(source, range.end), text: newText })).sort((a, b) => a.start - b.start);
		let [result, at] = ['', 0];
		for (const edit of edits) {
			if (edit.start < at) problems.push(`${file}: two edits for one place`);
			result += source.slice(at, edit.start) + edit.text;
			at = edit.end;
		}
		texts.set(file, result + source.slice(at));
		for (const edit of edits) if (!places.some((one) => one.start <= edit.start && edit.end <= one.end)) problems.push(`${file}:${position(source, edit.start).line + 1}: an edit where no name is`);
		for (const one of places) {
			let [written, from] = ['', one.start];
			for (const edit of edits) {
				if (edit.start < one.start || edit.end > one.end) continue;
				written += source.slice(from, edit.start) + edit.text;
				from = edit.end;
			}
			written += source.slice(from, one.end);
			const names = read(one, written);
			if (!names) {
				problems.push(`${file}:${position(source, one.start).line + 1}: "${written}" can't be read`);
				continue;
			}
			for (const [i, item] of one.things.entries()) found.set(root_of(item), [...(found.get(root_of(item)) ?? []), [names[i], `${file}:${position(source, one.start).line + 1}`]]);
		}
	}
	const changed = [...found].filter(([item, list]) => list.some(([now]) => now !== item.name));
	const target = targets.map(root_of).find((item) => changed.some(([other]) => other === item));
	if (!target) problems.push('what was meant has no new name');
	for (const [item, list] of changed) {
		if (item !== target && !target?.also.includes(item)) problems.push(`another ${item.what} \`${item.name}\` has a new name in ${list.filter(([now]) => now !== item.name).map(([, at]) => at).join(', ')}`);
		else for (const [now, at] of list) if (now !== name) problems.push(`${at} keeps \`${now}\``);
	}
	return { problems: [...new Set(problems)], texts };
}

const uri = (file) => pathToFileURL(file).href;

function lay(folder, texts) {
	for (const [file, content] of texts) {
		fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
		fs.writeFileSync(path.join(folder, file), content);
	}
}

async function check(folder) {
	const child = spawn(runes, ['check', '--typescript', 'tsrs', '--output', 'machine', '--threshold', 'error'], { cwd: folder });
	let output = '';
	for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (output += part));
	await new Promise((resolve) => child.on('close', resolve));
	return output.split('\n').filter((line) => / ERROR /.test(line) || !/^\d+ /.test(line)).filter(Boolean).map((line) => line.replace(/^\d+ /, '')).slice(0, 5);
}

/** What Blood says about texts, one after the other. */
async function blood_judge() {
	const folder = path.join(root, 'tests/check/blood');
	const client = new Client(runes, ['lsp'], { cwd: folder });
	await client.start();
	const address = uri(path.join(folder, `src/Random${process.pid}${Math.random().toString(36).slice(2)}.svelte`));
	client.notify('textDocument/didOpen', { textDocument: { uri: address, languageId: 'svelte', version: 0, text: '' } });
	let version = 0;
	return {
		async check(source) {
			version++;
			const shown = client.next((message) => message.method === 'textDocument/publishDiagnostics' && message.params.uri === address && message.params.version === version && message);
			client.notify('textDocument/didChange', { textDocument: { uri: address, version }, contentChanges: [{ text: source }] });
			await shown;
			return client.diagnostics.get(address).diagnostics.filter((item) => item.severity === 1).map((item) => `${item.range.start.line + 1} ${item.message.split('\n')[0]}`);
		},
		stop: () => client.stop()
	};
}

/**
 * What the page of each version of a project looks like, on a server. All are one build, because Blood takes seconds
 * for its library and little for a component.
 */
async function render_all(seed, versions) {
	const app = path.join(root, 'tests/blood');
	const require = createRequire(path.join(app, 'package.json'));
	const load = (name) => import(pathToFileURL(require.resolve(name)).href);
	const [{ build }, { svelte }, compiler, { blood }] = await Promise.all(['vite', '@sveltejs/vite-plugin-svelte', 'blood-runes', 'blood-runes/vite'].map(load));
	const folder = path.join(app, `.random-${seed}-${process.pid}`);
	fs.rmSync(folder, { recursive: true, force: true });
	for (const [i, texts] of versions.entries()) lay(path.join(folder, `v${i}`), texts);
	// The paths of the tsconfig.json, for each version
	const resolveId = (id, importer) => {
		if (id === 'virtual:entry') return id;
		const own = importer && /^(.*[\\/]v\d+)[\\/]/.exec(importer)?.[1];
		if (!own) return;
		const relative = id === '$lib' ? 'src/lib/index.ts' : id.replace(/^(\$lib|parts)\//, 'src/lib/').replace(/^@acme\/ui\//, 'packages/ui/');
		if (relative === id) return;
		const file = path.join(own, relative);
		return fs.existsSync(file) ? file : `${file}.ts`;
	};
	const entry = `import { render } from 'svelte/server';\n${versions.map((_, i) => `import V${i} from ${JSON.stringify(path.join(folder, `v${i}/src/App.svelte`))};`).join('\n')}\nexport const pages = [${versions.map((_, i) => `V${i}`)}].map((App) => { try { return render(App).body; } catch (error) { return 'failed: ' + error.message; } });\n`;
	try {
		await build({
			root: app,
			configFile: false,
			logLevel: 'error',
			build: { ssr: true, outDir: path.join(folder, 'out'), minify: false, rollupOptions: { input: 'virtual:entry', output: { entryFileNames: 'entry.mjs' }, onwarn() {} } },
			ssr: { noExternal: true },
			plugins: [{ name: 'random', enforce: 'pre', resolveId, load: (id) => (id === 'virtual:entry' ? entry : undefined) }, blood(), svelte({ compiler, configFile: false, onwarn() {} })]
		});
		const { pages } = await import(pathToFileURL(path.join(folder, 'out/entry.mjs')).href);
		return pages.map((page) => page.replaceAll(/<!--.*?-->/g, ''));
	} finally {
		if (!keep) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
	}
}

const is_blood = (source) => source.includes('<script lang="blood">');

async function try_project(seed, blood) {
	const project = make(seed);
	const { next, maybe, pick } = chance(seed + 0.5);
	const folder = path.join(root, `tests/check/.random-${seed}`);
	fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
	const options = { module: 'esnext', moduleResolution: 'bundler', target: 'esnext', strict: true, types: [], noEmit: true };
	const texts = new Map([...project.files].map(([file, { source }]) => [file, source]));
	lay(folder, texts);
	const own = [...project.files.keys()].some((file) => file.startsWith('packages/'));
	lay(folder, [
		['tsconfig.json', JSON.stringify({ compilerOptions: { ...options, allowJs: seed % 2 === 0, paths: { $lib: ['./src/lib/index.ts'], '$lib/*': ['./src/lib/*'], 'parts/*': ['./src/lib/*'], '@acme/ui/*': ['./packages/ui/*'] } }, include: ['src'] })],
		...(own ? [['packages/ui/tsconfig.json', JSON.stringify({ compilerOptions: options, include: ['.'] })]] : [])
	]);
	const before = wrong.length;
	const started = Date.now();
	const report = (what) => {
		wrong.push(`seed ${seed} (${project.mode}): ${what}`);
		if (verbose) console.log(wrong.at(-1));
	};
	const problems = await check(folder);
	if (own) problems.push(...(await check(path.join(folder, 'packages/ui'))));
	for (const [file, source] of texts) if (is_blood(source)) problems.push(...(await blood.check(source)).map((problem) => `${file}:${problem}`));
	if (problems.length) report(`the project isn't right to begin with: ${problems.join('; ')}`);
	counts.projects++;

	const client = new Client(runes, ['lsp'], { cwd: folder });
	await client.start({ workspaceFolders: [{ uri: uri(folder), name: 'random' }], rootUri: uri(folder) });
	const open = (file) => client.notify('textDocument/didOpen', { textDocument: { uri: uri(path.join(folder, file)), languageId: file.endsWith('.ts') ? 'typescript' : file.endsWith('.js') ? 'javascript' : 'svelte', version: 1, text: texts.get(file) } });
	const close = (file) => client.notify('textDocument/didClose', { textDocument: { uri: uri(path.join(folder, file)) } });
	// With all files open there is less to find.
	const all = maybe(0.4);
	// What the editor has isn't always saved.
	const saved = all && maybe(0.5) ? new Map([...texts].map(([file, text]) => [file, `\n\n${text}`])) : texts;
	if (saved !== texts) lay(folder, saved);
	if (all) for (const file of texts.keys()) open(file);
	const seen = new Set();
	/** Results to render, those that reach other files first. */
	const samples = [];
	// One use of each name in a file and two in a project, or all of them with --all
	const asked = new Map();
	for (const [, [file, { source, places }]] of [...project.files].map((entry) => [next(), entry]).sort((a, b) => a[0] - b[0])) {
		if (problems.length) break;
		if (!all) open(file);
		const order = places.map((one) => [next(), one]).sort((a, b) => a[0] - b[0]);
		for (const [, one] of order) {
			// In `{name}` and `name={value}`, each of the names.
			const written = source.slice(one.start, one.end);
			const matches = [...written.matchAll(/\w+/g)].filter(([word], i) => word !== 'as' && !(i === 0 && word === 'bind' && written.startsWith('bind:')));
			for (const [i, match] of matches.entries()) {
				const asked_thing = matches.length === one.things.length ? one.things[i] : one;
				const uses = asked.get(asked_thing) ?? [];
				if (!asks_all && (uses.length === 2 || uses.includes(file))) continue;
				asked.set(asked_thing, [...uses, file]);
				const upper = /^[A-Z]/.test(match[0]);
				// Sometimes a name that something else has already
				const name = upper ? 'Zed' : is_blood(source) && maybe(0.25) ? pick(WORDS) : 'zed';
				if (name === match[0]) continue;
				const answer = await client.request('textDocument/rename', { textDocument: { uri: uri(path.join(folder, file)) }, position: position(source, one.start + match.index), newName: name }).catch((error) => error.message.replace('textDocument/rename: ', ''));
				const at = `${file}:${position(source, one.start).line + 1} ${written}, ${match[0]} (${one.things.map((item) => item.what).join(', ')})`;
				if (typeof answer === 'string') {
					counts.refused++;
					const reason = answer.replace(/`[^`]*`/g, '`…`').replace(/\b[\w.]+\.(svelte|ts|js)(:\d+)?/g, '….$1');
					reasons.set(reason, [...(reasons.get(reason) ?? []), `seed ${seed}: ${at}`]);
					continue;
				}
				const list = Object.entries(answer?.changes ?? Object.fromEntries((answer?.documentChanges ?? []).map((change) => [change.textDocument.uri, change.edits])));
				if (!list.length) {
					counts.nothing++;
					reasons.set('nothing', [...(reasons.get('nothing') ?? []), `seed ${seed}: ${at}`]);
					continue;
				}
				counts.renamed++;
				const changes = new Map(list.map(([address, edits]) => [path.relative(folder, fileURLToPath(address)).replaceAll('\\', '/'), edits]));
				const { problems, texts: after } = judge(project, one.things, name, changes);
				if (problems.length) {
					report(`${at}: ${problems.join('; ')}`);
					continue;
				}
				samples.push({ at: `${at} to ${name}`, after, rank: (changes.size > 1 ? 1 : 0) + (name === 'zed' || upper ? 0 : 1) + next() });
				// A look at some results by those who know the languages, in case the model is wrong
				const key = JSON.stringify([...changes].sort());
				if (seen.has(key) || next() > (name === 'zed' || upper ? 0.06 : 0.25)) continue;
				seen.add(key);
				counts.confirmed++;
				lay(folder, [...after].filter(([other]) => changes.has(other)));
				const doubts = await check(folder);
				for (const other of changes.keys()) if (is_blood(after.get(other))) doubts.push(...(await blood.check(after.get(other))).map((problem) => `${other}:${problem}`));
				lay(folder, [...saved].filter(([other]) => changes.has(other)));
				if (doubts.length) report(`${at}: right for the model, but not for ${doubts.join('; ')}`);
			}
		}
		// Anywhere else there is some answer as well.
		for (let i = 0; i < 5; i++) await client.request('textDocument/rename', { textDocument: { uri: uri(path.join(folder, file)) }, position: position(source, Math.floor(next() * source.length)), newName: 'zed' }).catch(() => {});
		if (client.ended !== undefined) {
			report(`the server ended with ${client.ended} in ${file}: ${client.errors.slice(-500)}`);
			break;
		}
		if (!all) close(file);
	}
	await client.stop();
	if (renders && !problems.length) {
		const chosen = samples.sort((a, b) => b.rank - a.rank).slice(0, 12);
		const [first, ...pages] = await render_all(seed, [texts, ...chosen.map(({ after }) => after)]).catch((error) => [`failed: ${error.message}`]);
		if (first.startsWith('failed')) report(`the page ${first}`);
		else for (const [i, { at }] of chosen.entries()) if (pages[i] !== first) report(`${at}: the page is another one afterwards\n${first}\n${pages[i]}`);
		counts.rendered += pages.length;
	}
	if (verbose) console.log(`seed ${seed} (${project.mode}): ${project.files.size} files, ${(Date.now() - started) / 1000} s`);
	if (!keep || !process.env.KEEP_ALL && wrong.length === before) fs.rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
}

const seeds = Array.from({ length: rounds }, (_, i) => first + i);
await Promise.all(
	[1, 2, 3, 4].map(async () => {
		const blood = await blood_judge();
		for (let seed; (seed = seeds.shift()) !== undefined; ) await try_project(seed, blood);
		await blood.stop();
	})
);
for (const line of wrong.slice(0, 40)) console.log(`WRONG: ${line}`);
for (const [reason, places] of [...reasons].sort((a, b) => b[1].length - a[1].length)) console.log(`${reason === 'nothing' ? 'no answer' : 'refused'} ${places.length} times: ${reason} (${places[0]})`);
console.log(`${counts.projects} projects from seed ${first}: ${counts.renamed} renames, ${counts.confirmed} of them checked by the languages and ${counts.rendered} rendered, ${counts.refused} refused (${Math.round((100 * counts.refused) / (counts.refused + counts.renamed))}%), ${counts.nothing} without an answer, ${wrong.length} wrong`);
process.exit(wrong.length || !counts.renamed ? 1 : 0);
