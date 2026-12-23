// Compares our analysis of components with Svelte's, or the first error of both. The phases after
// `analysis` turn on an option: `dev`, `experimental.customRenderer` or `customElement`.
// `analysis-legacy` and `analysis-legacy-dev` and so on let each component show if it has runes. The others
// run with `runes: true`.
// `module` compares JavaScript files, as for `.svelte.js`.
// usage: node tests/analysis.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--phase scopes|analysis[-legacy][-dev|-renderer|-element]|module] [--show N] [--sample N] [--known N]
// --sample takes every Nth file.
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
const runes = phase.includes('-legacy') ? undefined : true;
const show = +option('--show', 5);
const sample = +option('--sample', 1);
// The number of differences that are left for now.
const known = +option('--known', 0);
const [svelte, ...inputs] = args;
const load = (file) => import(pathToFileURL(path.join(path.resolve(svelte), 'src/compiler', file)));
const { parse } = await load('phases/1-parse/index.js');
const { remove_typescript_nodes } = await load('phases/1-parse/remove_typescript_nodes.js');
const { svelte_options_customrenderer_disabled } = await load('errors.js');
const { create_scopes, ScopeRoot } = await load('phases/scope.js');
const { analyze_component, analyze_module } = await load('phases/2-analyze/index.js');
const { validate_component_options, validate_module_options } = await load('validate-options.js');
const state = await load('state.js');

let files = [];
const add = (file) => {
	if (file.startsWith('@')) return fs.readFileSync(file.slice(1), 'utf8').split('\n').filter(Boolean).forEach(add);
	if (!fs.statSync(file).isDirectory()) return files.push(path.resolve(file));
	for (const entry of fs.readdirSync(file, { withFileTypes: true, recursive: true })) {
		if (entry.isFile() && entry.name.endsWith(phase === 'module' ? '.js' : '.svelte')) files.push(path.resolve(entry.parentPath, entry.name));
	}
};
inputs.forEach(add);
// Loose mode is for editors, and they don't go on to the analysis.
files = files.filter((file) => !file.includes('/loose-')).sort().filter((_, i) => i % sample === 0);

const position = (node) => (node?.start === undefined ? '-' : `${node.start}:${node.end}`);

function label(node) {
	if (node.type !== 'Fragment') return position(node);
	if (!node.nodes.length) return 'fragment';
	return `fragment ${position(node.nodes[0])} ${position(node.nodes.at(-1))}`;
}

const squash = (name) => name.replace(/[ _]/g, '');

function dump({ module, instance, template }) {
	const labels = new Map([[template.scope, 'template'], [instance.scope, 'instance'], [module.scope, 'module']].filter(([scope]) => scope));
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
			if (binding.prop_alias && phase !== 'scopes') line += ` alias ${binding.prop_alias}`;
			if (binding.metadata?.deep) line += ' deep';
			for (const name of binding.metadata?.exclude_props ?? []) line += ` without ${name}`;
			if (binding.blocker) line += ` waits ${blocker(binding.blocker)}`;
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

function without_types(root) {
	if (!root.metadata.ts) return root;
	const result = {
		...root,
		fragment: root.fragment && remove_typescript_nodes(root.fragment),
		instance: root.instance && remove_typescript_nodes(root.instance),
		module: root.module && remove_typescript_nodes(root.module)
	};
	const custom_element = root.options?.customElement;
	if (custom_element?.extend) custom_element.extend = remove_typescript_nodes(custom_element.extend);
	return result;
}

function find_components(ast) {
	const found = new Set();
	const visit = (node) => {
		if (Array.isArray(node)) return node.forEach(visit);
		if (!node || typeof node !== 'object') return;
		if (node.metadata?.scopes) found.add(node);
		for (const key in node) if (key !== 'metadata') visit(node[key]);
	};
	visit(ast);
	return found;
}

function find_scopes(source) {
	const root = without_types(parse(source));
	const scope_root = new ScopeRoot();
	const scopes_of = (ast, reactive, parent) => {
		const result = create_scopes(ast ?? { type: 'Program', sourceType: 'module', start: -1, end: -1, body: [] }, scope_root, reactive, parent);
		// Where the scopes for slots are.
		result.scopes.components = find_components(ast?.type === 'Fragment' && ast);
		return result;
	};
	const module = scopes_of(root.module?.content, false, null);
	const instance = scopes_of(root.instance?.content, true, module.scope);
	const template = scopes_of(root.fragment, false, instance.scope);
	return { module, instance, template };
}

const blocker = (node) => `${node.object.name}[${node.property.value}]`;
const name_of = (binding) => (binding ? `${binding.node.name}@${position(binding.node)}` : '-');

// The same lines as in pkg/phases/src/analysis.blood.
function dump_analysis(root, a) {
	for (const { scopes } of [a.module, a.instance, a.template]) scopes.components = new Set();
	a.template.scopes.components = find_components(root.fragment);
	const lines = dump(a);
	const flags = {
		slots: a.uses_slots,
		'component-bindings': a.uses_component_bindings,
		'render-tags': a.uses_render_tags,
		'event-attributes': a.uses_event_attributes,
		context: a.needs_context,
		props: a.needs_props,
		'custom-element': a.custom_element,
		inject: a.inject_styles,
		global: a.css.has_global,
		[`id ${position(a.props_id)}`]: a.props_id
	};
	lines.push([`component ${a.name}`.trim(), ...Object.keys(flags).filter((name) => flags[name])].join(' '));
	const expression = (title, e) => {
		let line = '';
		if (e.has_state) line += ' state';
		if (e.has_call) line += ' call';
		if (e.has_await) line += ' await';
		if (e.has_member_expression) line += ' member';
		if (e.has_assignment) line += ' assignment';
		for (const binding of e.dependencies) line += ` reads ${name_of(binding)}`;
		for (const binding of e.references) line += ` mentions ${name_of(binding)}`;
		for (const found of e.blockers().elements) line += ` waits ${blocker(found)}`;
		if (line) lines.push(title + line);
	};
	const seen = new Set();
	const visit = (node) => {
		if (Array.isArray(node)) return node.forEach(visit);
		if (!node || typeof node !== 'object' || seen.has(node)) return;
		seen.add(node);
		for (const key in node) if (key !== 'metadata') visit(node[key]);
		const m = node.metadata;
		if (!m || !node.type) return;
		const at = label(node);
		if (m.expression) expression(`node ${at}`, m.expression);
		m.arguments?.forEach((argument, i) => expression(`argument ${i} of ${at}`, argument));
		if (m.parameters) expression(`parameters of ${at}`, m.parameters);
		if (m.promises_id) lines.push(`promises ${at} ${m.promises_id.name}`);
		if (m.dynamic) lines.push(`${node.type === 'Fragment' ? 'dynamic' : 'dynamic renderer'} ${at}`);
		if (m.can_hoist) lines.push(`hoisted ${at}`);
		if (m.needs_clsx) lines.push(`clsx ${at}`);
		if (m.delegated) lines.push(`delegated ${at}`);
		if (m.contains_group_binding) lines.push(`group block ${at}`);
		if (node.type === 'BindDirective' && m.binding !== undefined) lines.push(`bound ${at} ${name_of(m.binding)}`);
		if (m.binding_group_name) lines.push([`group ${at} ${m.binding_group_name.name}`, ...m.parent_each_blocks.map(position)].join(' '));
		if (m.flattened) lines.push([`branches ${at}`, ...m.flattened.map(position)].join(' '));
		if (node.type !== 'RegularElement' && node.type !== 'SvelteElement') return;
		let line = `element ${at}`;
		if (m.svg) line += ' svg';
		if (m.mathml) line += ' mathml';
		if (m.has_spread) line += ' spread';
		if (m.scoped) line += ' scoped';
		if (m.synthetic_value_node) line += ` value ${position(m.synthetic_value_node)}`;
		for (const attribute of node.attributes) if (attribute.start === -1) line += ` with ${attribute.name}`;
		lines.push(line);
	};
	visit(root.fragment);

	for (const [body, fields] of a.classes) {
		const block = [`class ${position(body)}${fields.has_computed_declaration ? ' computed' : ''}`];
		const add = (name, field) => block.push(`  ${name} ${field.type} ${position(field.node)} #${field.key.name} ${position(field.value)}${field.proxy ? ' proxy' : ''}`);
		for (const [name, field] of fields.public) add(typeof name === 'string' ? name : position(name), field);
		for (const [name, field] of fields.private) add(`#${name}`, field);
		lines.push(block.join('\n'));
	}
	for (const node of a.async_deriveds) lines.push(`async derived ${position(node)}`);
	for (const { name, alias } of a.exports) lines.push(`export ${name} ${alias ?? '-'}`);
	for (const [name, node] of a.slot_names) lines.push(`slot ${name} ${position(node)}`);
	const nodes = (title, list) => {
		if (list.length) lines.push([title, ...list.map((node) => position(node.start === undefined ? node.declarations?.[0] : node))].join(' '));
	};
	nodes('hoisted statements', a.instance_body.hoisted);
	nodes('sync', a.instance_body.sync);
	nodes('declarations', a.instance_body.declarations);
	a.instance_body.async.forEach((step, i) => nodes(`step ${i}${step.has_await ? ' await' : ''}`, step.nodes));
	if (!a.runes) dump_legacy(a, lines, seen);
	for (const { code, position, message } of state.warnings) {
		lines.push(`warning ${code} ${position?.join(':') ?? '-'} ${message.replaceAll('\n', ' ')}`);
	}
	return lines;
}

function dump_legacy(a, lines, nodes) {
	const flags = { 'maybe-runes': a.maybe_runes, 'uses-props': a.uses_props, 'uses-rest': a.uses_rest_props, accessors: a.accessors, immutable: a.immutable };
	lines.push(['legacy', ...Object.keys(flags).filter((name) => flags[name])].join(' '));
	const names = (bindings) => [...bindings].map((binding) => ` ${name_of(binding)}`).join('');
	[...a.reactive_statements].forEach(([node, { assignments, dependencies }], i) => {
		lines.push(`statement ${i} ${position(node)} sets${names(assignments)} needs${names(dependencies)}`);
	});
	for (const node of nodes) {
		if (node.type === 'EachBlock' && node.metadata.transitive_deps.size) lines.push(`list ${label(node)} from${names(node.metadata.transitive_deps)}`);
	}
	for (const scope of new Set([a.module, a.instance, a.template].flatMap(({ scopes }) => [...scopes.values()]))) for (const binding of scope.declarations.values()) {
		if (binding.legacy_indirect_bindings.size) lines.push(`changes of ${name_of(binding)} reach${names(binding.legacy_indirect_bindings)}`);
	}
}

function analyze(source, filename) {
	if (phase === 'module') {
		const nothing = { scopes: new Map(), ast: null };
		const a = analyze_module(source, validate_module_options({ filename, experimental: { async: true } }, ''));
		return dump_analysis(
			{ fragment: null },
			{ exports: [], slot_names: new Map(), css: {}, instance_body: { hoisted: [], sync: [], declarations: [], async: [] }, ...a, name: '', instance: nothing, template: nothing }
		);
	}
	const customRenderer = phase.endsWith('-renderer') ? 'renderer' : undefined;
	const options = validate_component_options(
		{ filename, runes, dev: phase.endsWith('-dev'), customElement: phase.endsWith('-element'), experimental: { async: true, customRenderer } },
		''
	);
	const parsed = parse(source);
	const { customElement, customRenderer: renderer, ...own } = parsed.options ?? {};
	if (renderer !== undefined) {
		if (!customRenderer) svelte_options_customrenderer_disabled(parsed.options.attributes.find(({ name }) => name === 'customRenderer'));
		options.experimental.customRenderer = () => renderer;
	}
	const root = without_types(parsed);
	const analysis = analyze_component(root, source, {
		...options,
		...own,
		runes: () => own.runes ?? runes,
		customElementOptions: customElement,
		css: 'css' in own ? () => own.css ?? 'external' : options.css
	});
	return dump_analysis(root, analysis);
}

function expected(source, file) {
	const view = source.replace(/^\ufeff/, '');
	state.reset({ warning: () => phase !== 'scopes', filename: file });
	state.set_source(view);
	try {
		return phase === 'scopes' ? dump(find_scopes(view)) : analyze(view, file);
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
	theirs.push(expected(fs.readFileSync(file, 'utf8'), file));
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
