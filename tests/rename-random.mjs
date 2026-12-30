// Renames names in small random projects, whose components use each other in random ways: only with Blood, only with
// TypeScript or both, and through paths, aliases, `index.ts`, `import * as` or another package.
//
// The projects come from a model that knows for each name what it stands for: a prop, a field of values that go from
// one component to another, a variable, or a name that a text shows. So it also knows what has to have the new name
// afterwards, whatever file it is in. The test reads that from the edited text. It shares no code with the server, and a
// rename that forgets a place, or changes a place too many, is wrong even if nothing reports an error. `runes check` and
// Blood confirm that each project is right before, and that some of the results are. With --render, some are also
// built with Vite, and the pages have to look the same before and after.
//
// With --programs, each result in Blood code is built, and has to be the same program as before: `same-program.mjs`
// compares the WebAssembly. That needs no idea of what can go wrong. For this, each project also has a component made of
// forms in which the same word means several things.
//
// Most names that others can use are refused. The test says how many are, because a server that refuses everything is
// never wrong. Few words are used for everything, so that different things often have the same name. A rename that
// starts in TypeScript is TypeScript's own, and only must not touch Blood code.
//
// usage: node tests/rename-random.mjs [--seed 1] [--rounds 10] [--render] [--programs] [--odd] [--keep] [--verbose] [--all]. Needs out/runes, Blood, and `npm ci --prefix
// tests/check --ignore-scripts`. With --keep, a project with a wrong rename stays in tests/check/.random-N.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Client } from './lsp-client.mjs';
import { builder, judge_program } from './same-program.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const runes = process.env.RUNES ?? path.join(root, 'out/runes');
const option = (name, fallback) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback);
const first = option('--seed', 1);
const rounds = option('--rounds', 10);
const renders = process.argv.includes('--render');
const builds = process.argv.includes('--programs');
const only_odd = process.argv.includes('--odd');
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
		// What it derives can show its names
		const [derive, shown] = pick([['', ''], ['@derive(Eq) ', ''], ['@derive(Show, Eq) ', '"${KEPT}"'], ['@derive(std.Json) ', 'std.json.encode(KEPT)']]);
		if (shown) for (const one of [inner.type, inner.a, inner.b]) one.is_shown = true;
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
		if (shown) template.push(text`<u>{${shown.split('KEPT')[0]}${kept}${shown.split('KEPT')[1]}}</u>\n`);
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
		declared.push(text`${derive}struct ${inner.type} { ${inner.a}: i64, ${inner.b}: str }`);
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
		return text`<script lang="ts">\n${lines([has_snippet && "import type { Snippet } from 'svelte';", ...imports.list, ...body])}</script>\n\n${template}`;
	}

	// The page with everything
	const app = { index: total, is_blood: false, is_app: true, file: 'src/App.svelte', props: [], own: new Map(shapes.map((shape) => [shape, shape])), way };
	const page = compose(app);
	files.set(app.file, page);

	const ending = maybe(0.15) ? '\r\n' : '\n';
	return { seed, mode, components, files: new Map([...files].map(([file, parts]) => [file, render(parts, ending)])) };
}

// The judge

const wrong = [];
const counts = { odd: 0, built: 0, late: 0, elsewhere: 0, rendered: 0, projects: 0, renamed: 0, refused: 0, nothing: 0, confirmed: 0 };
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
		if (item.is_shown) problems.push(`\`${item.name}\` is in a text of the page`);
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

/** A component with Blood in which few words mean many things. */
function odd(seed) {
	const { pick, maybe, below } = chance(seed);
	const words = ['price', 'theme', 'description', 'row', 'state'];
	const types = ['Note', 'Todo', 'URL', 'Subscription'];
	const taken = new Set();
	const free = (list) => {
		const word = pick(list.filter((one) => !taken.has(one)).concat(`${pick(list)}${taken.size}`));
		taken.add(word);
		return word;
	};
	const [script, tags, imports] = [[], [], []];
	/** Names of fields and variants that constants and types have as well */
	const shared = [];
	let module = '';
	const pieces = [
		() => {
			const [type, value] = [free(types), free(words)];
			const [a, b] = [maybe(0.5) ? pick(types) : pick(words), pick(['id', 'more'])];
			shared.push(a);
			const [derive, shown] = pick([['', ''], ['@derive(Eq)', ''], ['@derive(std.Json)', `{std.json.encode(${value})}`], ['@derive(Show)', `{"$${value}"}`], ['@derive(Eq, std.Show)', `{"\${${value}}"}`]]);
			script.push(`${derive}${derive && pick([' ', '\n\t'])}${pick(['', 'priv ', 'pub '])}struct ${type} { ${a}: str, ${b}: i64 }`, `let ${value}: ${type} = $state(${type} { ${a}: "a", ${b}: 1 })`);
			tags.push(`{${value}.${a}}{${value}.${b}}${shown}`);
		},
		() => {
			const [fn, a] = [free(words), pick(words)];
			const after = pick(['€', '°', '…', '–', 'é', ' ', '.', '-', '', '😀']);
			script.push(pick([`fn ${fn}(${a}: i64) -> str { let ${a} = ${a} * 2; "$${a}${after}" }`, `fn ${fn}(${a}: i64) -> str { let one = ${a} + 1; if one > 2 { let ${a} = one * 3; return "$${a}${after}" }; "\${${a}}${after}$$${a}" }`, `fn ${fn}(${a}: i64) -> str { let all = ""; for ${a} in 0..${a} { all.push("$${a}${after}") }; "$all$${a}${after}" }`]));
			tags.push(`{${fn}(3)}`);
		},
		() => {
			const same = shared.filter((one) => types.includes(one) && !taken.has(one));
			const constant = same.length ? free([pick(same)]) : free(types);
			script.push(`const ${constant}: i64 = 3`);
			tags.push(`{${constant} + 1}`);
		},
		() => {
			const [type, value] = [free(types), free(words)];
			const [a, b] = [pick(types), 'Last'];
			const [derive, shown] = pick([['', ''], ['@derive(Copy, Eq) ', ''], ['@derive(Copy, Show) ', `{"$${value}"}`]]);
			script.push(`${derive}${pick(['', 'priv '])}enum ${type} { ${a}, ${b} }`, `let ${value}: ${type} = $state(.${a})`);
			tags.push(`{#if ${value} is .${a}}1{:else}2{/if}${shown}`, `{match ${value} { .${a} => 5i64, ${type}.${b} => 6 }}`);
		},
		() => {
			const [type, value, inner] = [free(types), free(words), free(types)];
			const a = pick(words);
			script.push(`struct ${inner} { ${a}: i64 }`, `enum ${type} { ${inner}(${inner}), Nothing }`, `let ${value}: ${type} = $state(${type}.${inner}(${inner} { ${a}: 4 }))`);
			tags.push(`{#if ${value} is .${inner}(${a})}{${a}.${a}}{/if}`);
		},
		() => {
			const [value, a] = [free(words), pick(words)];
			script.push(`let ${value}: Vec<i64> = $state([1, 2, 3])`);
			tags.push(`{#each ${value} as ${a}, i}{${a}}{#each ${value}.filter({ ${a} => ${a} > 1 }) as ${a}}{${a} + i.to_i64()}{/each}{/each}`, `{${value}.len()}`);
		},
		() => {
			const name = free(['row', 'cell']);
			const a = pick(words);
			tags.push(`{#snippet ${name}(${a}: i64)}<b>{${a}}{"$${a}€"}</b>{/snippet}{@render ${name}(2)}`);
		},
		() => {
			const name = free(words);
			module = `<script module>\n\tconst ${pick(['hidden', name])} = 1;\n</script>\n\n`;
			imports.push(`import { ${pick([name, `other as ${name}`])} } from './other.js'`);
			tags.push(`<button onclick={() => ${name}(1)}>a</button>`);
		}
	];
	for (let i = 0, count = 3 + below(3); i < count; i++) pick(pieces)();
	if (shared.some((one) => types.includes(one)) && maybe(0.7)) pieces[2]();
	if (maybe(0.3)) script.push('$effect { console.log(1) }');
	return `${module}<script lang="blood">\n${[...imports, ...script].map((line) => `\t${line}\n`).join('')}</script>\n\n${tags.join('\n')}\n`;
}

/** Renames every word of an odd component. Whether that is right is only for the programs to say. */
async function try_odd(seed, blood, build) {
	let source;
	for (let i = 0; i < 40 && !source; i++) {
		const text = odd(seed * 40 + i);
		if (!(await blood.check(text)).length && (await build(text).catch(() => undefined))) source = text;
	}
	if (!source) return;
	counts.odd++;
	const { maybe, pick } = chance(seed + 0.7);
	const folder = path.join(root, 'tests/check/blood');
	const file = uri(path.join(folder, `src/Odd${seed}.svelte`));
	const client = new Client(runes, ['lsp'], { cwd: folder });
	await client.start();
	client.notify('textDocument/didOpen', { textDocument: { uri: file, languageId: 'svelte', version: 1, text: source } });
	const seen = new Set();
	for (const match of source.matchAll(/[A-Za-z_]\w*/g)) {
		if (client.ended !== undefined) break;
		const old = match[0];
		const name = maybe(0.35) ? (/^[A-Z]/.test(old) ? pick(['Note', 'Todo', 'URL', 'Last', 'Kind']) : pick(['price', 'theme', 'row', 'hidden', 'state', 'derived', 'effect', 'props'])) : /^[A-Z]/.test(old) ? 'Zed' : 'zed';
		if (name === old) continue;
		const answer = await client.request('textDocument/rename', { textDocument: { uri: file }, position: position(source, match.index), newName: name }).catch((error) => error.message.replace('textDocument/rename: ', ''));
		const edits = typeof answer === 'string' ? undefined : answer?.changes?.[file];
		if (typeof answer === 'string') refuse(answer, `odd ${seed}: ${old}`);
		if (!edits?.length || seen.has(JSON.stringify(edits))) continue;
		seen.add(JSON.stringify(edits));
		counts.renamed++;
		counts.built++;
		const problem = await judge_program(build, source, edits, old, name);
		if (problem) report_odd(seed, `${old} at ${position(source, match.index).line + 1} to ${name}: ${problem}`, source);
	}
	if (client.ended === undefined) await client.stop();
	else report_odd(seed, `the server ended with ${client.ended}: ${client.errors.slice(0, 200)}`, source);
}

function report_odd(seed, what, source) {
	wrong.push(`odd ${seed}: ${what}`);
	if (verbose) console.log(`${wrong.at(-1)}\n${keep ? source : ''}`);
}

/** Counts a refusal. One that is only about time says nothing about names. */
function refuse(answer, at) {
	if (answer.includes('takes too long')) {
		counts.late++;
		return;
	}
	counts.refused++;
	const reason = answer.replace(/`[^`]*`/g, '`…`').replace(/\b[\w.]+\.(svelte|ts|js)(:\d+)?/g, '….$1');
	reasons.set(reason, [...(reasons.get(reason) ?? []), at]);
}

async function try_project(seed, blood, build) {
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
	const programs = new Set();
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
					if (!is_blood(source)) continue;
					refuse(answer, `seed ${seed}: ${at}`);
					continue;
				}
				const list = Object.entries(answer?.changes ?? Object.fromEntries((answer?.documentChanges ?? []).map((change) => [change.textDocument.uri, change.edits])));
				if (!list.length) {
					counts.nothing++;
					reasons.set('nothing', [...(reasons.get('nothing') ?? []), `seed ${seed}: ${at}`]);
					continue;
				}
				const changes = new Map(list.map(([address, edits]) => [path.relative(folder, fileURLToPath(address)).replaceAll('\\', '/'), edits]));
				if (!is_blood(source)) {
					const crossed = [...changes.keys()].filter((other) => texts.has(other) && is_blood(texts.get(other)));
					if (crossed.length) report(`${at}: changes ${crossed.join(', ')}`);
					counts.elsewhere++;
					continue;
				}
				counts.renamed++;
				const { problems, texts: after } = judge(project, one.things, name, changes);
				if (problems.length) {
					report(`${at}: ${problems.join('; ')}`);
					continue;
				}
				if (build && !programs.has(JSON.stringify([...changes]))) {
					programs.add(JSON.stringify([...changes]));
					counts.built++;
					const problem = await judge_program(build, source, changes.get(file), match[0], name);
					if (problem) report(`${at} to ${name}: another program: ${problem}`);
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
	[1, 2, 3, 4].map(async (worker) => {
		const blood = await blood_judge();
		const built = path.join(root, `out/programs/${process.pid}-${worker}`);
		const build = builds ? await builder(built) : undefined;
		for (let seed; (seed = seeds.shift()) !== undefined; ) {
			if (!only_odd) await try_project(seed, blood, build);
			if (build) await try_odd(seed, blood, build);
		}
		await blood.stop();
		fs.rmSync(built, { recursive: true, force: true });
	})
);
for (const line of wrong.slice(0, 40)) console.log(`WRONG: ${line}`);
for (const [reason, places] of [...reasons].sort((a, b) => b[1].length - a[1].length)) console.log(`${reason === 'nothing' ? 'no answer' : 'refused'} ${places.length} times: ${reason} (${places[0]})`);
console.log(`${counts.projects} projects and ${counts.odd} odd components from seed ${first}: ${counts.renamed} renames, ${counts.confirmed} of them checked by the languages and ${counts.rendered} rendered, ${counts.built} built, ${counts.refused} refused (${Math.round((100 * counts.refused) / (counts.refused + counts.renamed))}%), ${counts.late} out of time, ${counts.nothing} without an answer, ${counts.elsewhere} from TypeScript, ${wrong.length} wrong`);
process.exit(wrong.length || !counts.renamed ? 1 : 0);
