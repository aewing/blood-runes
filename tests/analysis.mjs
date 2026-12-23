// Compares our analysis of components with Svelte's, or the first error of both.
// usage: node tests/analysis.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... --phase scopes [--show N] [--sample N] [--known N] [--javascript]
// Svelte runs with `runes: true`, since we only have runes mode. --sample takes every Nth file, and
// --javascript leaves out files with TypeScript.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runPhase } from './phase.mjs';

const args = process.argv.slice(2);
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : args.splice(at, 2)[1];
};
const phase = option('--phase', 'scopes');
const show = +option('--show', 5);
const sample = +option('--sample', 1);
// The number of differences that are left for now.
const known = +option('--known', 0);
const at = args.indexOf('--javascript');
const javascript = at >= 0 && !!args.splice(at, 1);
const [svelte, ...inputs] = args;
const load = (file) => import(pathToFileURL(path.join(path.resolve(svelte), 'src/compiler', file)));
const { parse } = await load('phases/1-parse/index.js');
const { remove_typescript_nodes } = await load('phases/1-parse/remove_typescript_nodes.js');
const { create_scopes, ScopeRoot } = await load('phases/scope.js');
const state = await load('state.js');

let files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (!fs.statSync(file).isDirectory()) return files.push(path.resolve(file));
	for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && entry.name.endsWith('.svelte')) files.push(path.resolve(entry.parentPath, entry.name));
	}
};
inputs.forEach(add);
// Loose mode is for editors, and they don't go on to the analysis.
files = files.filter((file) => !file.includes('/loose-') && !(javascript && /lang=["']?ts/.test(fs.readFileSync(file, 'utf8')))).sort().filter((_, i) => i % sample === 0);

const position = (node) => (node?.start === undefined ? '-' : `${node.start}:${node.end}`);

function label(node) {
	if (node.type !== 'Fragment') return position(node);
	if (!node.nodes.length) return 'fragment';
	return `fragment ${position(node.nodes[0])} ${position(node.nodes.at(-1))}`;
}

const squash = (name) => name.replace(/[ _]/g, '');

function dump({ module, instance, template }) {
	const labels = new Map([[module.scope, 'module'], [instance.scope, 'instance'], [template.scope, 'template']]);
	const lines = [];
	for (const { scopes } of [module, instance, template]) {
		for (const [node, scope] of scopes) if (!labels.has(scope)) labels.set(scope, label(node));
		for (const node of scopes.components) {
			for (const [slot, scope] of Object.entries(node.metadata.scopes)) labels.set(scope, `slot ${slot} ${label(node)}`);
		}
	}
	for (const [scope, name] of labels) {
		const block = [`scope ${name} in ${labels.get(scope.parent) ?? '-'} depth ${scope.function_depth}`];
		for (const binding of scope.declarations.values()) {
			let line = `  ${binding.node.name} ${position(binding.node)} ${squash(binding.kind)} ${squash(binding.declaration_kind)} = ${position(binding.initial)}`;
			if (binding.mutated) line += ' mutated';
			if (binding.reassigned) line += ' reassigned';
			if (binding.metadata?.inside_rest) line += ' rest';
			if (binding.metadata?.is_template_declaration) line += ' statement';
			line += ' used' + binding.references.map(({ node }) => ` ${position(node)}`).join('');
			line += ' from' + binding.touches.filter(({ value }) => value.start !== undefined).map(({ value, scope }) => ` ${position(value)} in ${labels.get(scope)},`).join('');
			block.push(line);
		}
		for (const [used, nodes] of scope.references) block.push(`  uses ${used}${nodes.map(({ node }) => ` ${position(node)}`).join('')}`);
		lines.push(block.join('\n'));
	}
	for (const { scopes } of [template]) {
		for (const node of scopes.keys()) if (node.type === 'EachBlock') lines.push(`each ${label(node)} ${node.metadata.index.name}`);
	}
	return lines;
}

function find_scopes(source) {
	let root = parse(source);
	if (root.metadata.ts) {
		root = {
			...root,
			fragment: root.fragment && remove_typescript_nodes(root.fragment),
			instance: root.instance && remove_typescript_nodes(root.instance),
			module: root.module && remove_typescript_nodes(root.module)
		};
	}
	const scope_root = new ScopeRoot();
	const scopes_of = (ast, reactive, parent) => {
		const result = create_scopes(ast ?? { type: 'Program', sourceType: 'module', start: -1, end: -1, body: [] }, scope_root, reactive, parent);
		// Where the scopes for slots are.
		result.scopes.components = new Set();
		const visit = (node) => {
			if (Array.isArray(node)) return node.forEach(visit);
			if (!node || typeof node !== 'object') return;
			if (node.metadata?.scopes) result.scopes.components.add(node);
			for (const key in node) if (key !== 'metadata') visit(node[key]);
		};
		if (ast?.type === 'Fragment') visit(ast);
		return result;
	};
	const module = scopes_of(root.module?.content, false, null);
	const instance = scopes_of(root.instance?.content, true, module.scope);
	const template = scopes_of(root.fragment, false, instance.scope);
	return { module, instance, template };
}

function expected(source) {
	const view = source.replace(/^\ufeff/, '');
	state.reset({ warning: () => false, filename: undefined });
	state.set_source(view);
	try {
		return dump(find_scopes(view));
	} catch (error) {
		if (!error.code) return { crash: `${error.stack}` };
		return [`error ${error.code} ${error.position?.join(' ')} ${error.message}`];
	}
}

const blocks = (text) => text.split(/\n(?!  )/).filter(Boolean);
const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const out = path.join(root, `out/analysis-${process.pid}`);
const running = runPhase(phase, files, out);
const theirs = [];
for (const file of files) {
	theirs.push(expected(fs.readFileSync(file, 'utf8')));
	// Lets the workers' output through.
	if (theirs.length % 50 === 0) await new Promise(setImmediate);
}
await running;

const count = { same: 0, 'same error': 0, different: 0, 'different error': 0, 'only we fail': 0, 'only Svelte fails': 0, 'we crash': 0, 'Svelte crashes': 0 };
const codes = {};
let shown = 0;
files.forEach((file, index) => {
	const base = path.join(out, `${index}`);
	const reference = theirs[index];
	if (reference.crash) return count['Svelte crashes']++;
	let kind;
	let ours = [];
	if (fs.existsSync(`${base}.crash`)) {
		kind = 'we crash';
		ours = [fs.readFileSync(`${base}.crash`, 'utf8').match(/blood trap.*/)?.[0] ?? 'no report'];
	} else {
		const source = Buffer.from(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, ''));
		const unit = (at) => source.subarray(0, at).toString('utf8').length;
		ours = blocks(fs.readFileSync(base, 'utf8').replace(/^\d+\n/, '').replace(/\b(?:Binding|Declaration)Kind\.(\w+)/g, (_, name) => name.toLowerCase()).replace(/^error (\S+) (\d+) (\d+)/, (_, code, start, end) => `error ${code} ${unit(+start)} ${unit(+end)}`));
		const failed = [ours, reference].map((lines) => !!lines[0]?.startsWith('error '));
		const same = [...ours].sort().join('\n') === [...reference].sort().join('\n');
		if (same) kind = failed[0] ? 'same error' : 'same';
		else kind = failed[0] && failed[1] ? 'different error' : failed[0] ? 'only we fail' : failed[1] ? 'only Svelte fails' : 'different';
	}
	count[kind]++;
	if (kind.startsWith('same')) return;
	const code = [ours, reference].map((lines) => lines[0]?.match(/^error (\S+)/)?.[1] ?? '-').join(' / ');
	codes[`${kind}: ${code}`] = (codes[`${kind}: ${code}`] ?? 0) + 1;
	if (shown++ >= show) return;
	console.log(`\n${kind}: ${file}`);
	const lines = (blocks) => blocks.flatMap((block) => block.split('\n').map((line, i, all) => (i ? `${all[0]} |${line}` : line)));
	const only = (these, those) => lines(these).filter((line) => !lines(those).includes(line)).slice(0, 4).join('\n    ');
	console.log(`  ours:\n    ${only(ours, reference)}\n  theirs:\n    ${only(reference, ours)}`);
});
fs.rmSync(out, { recursive: true, force: true });
console.log(`\n${files.length} files`, count, codes);
process.exitCode = count.different + count['different error'] + count['only we fail'] + count['only Svelte fails'] + count['we crash'] > known ? 1 : 0;
