// Compares our `print` with Svelte's: code, source map, errors, and the calls to the user's functions.
// Each file is printed whole, then in random parts, without some of its positions, with random options
// and comments, and with nodes moved, copied, changed or removed. Trees that are made up add the nodes
// that other parsers have, and places in any order.
// usage: node tests/print.mjs SVELTE_PACKAGE (DIR|FILE|@LIST)... [--sample N] [--seed N] [--rounds N] [--made N] [--show N] [--verbose]
// Components are `.svelte` files. The content of `.js`, `.ts` and `.txt` files goes into a script, and
// lines with `=====` separate samples in the latter.
// `--verbose` also shows what only we print. Build npm/dist/runes.wasm first. Several workers share the files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const args = isMainThread ? process.argv.slice(2) : workerData.args;
const option = (name, value) => {
	const at = args.indexOf(name);
	return at < 0 ? value : args.splice(at, 2)[1];
};

if (isMainThread) {
	const all = [...args];
	const show = +option('--show', 3);
	const workers = Math.min(4, Math.max(1, Math.floor((os.freemem() + 6e9) / 3e9)));
	const count = {};
	const shown = [];
	await Promise.all(
		Array.from({ length: workers }, (_, part) => {
			const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { args: all, part, workers } });
			worker.on('message', ({ kind, result, text }) => {
				count[kind] ??= {};
				count[kind][result] = (count[kind][result] ?? 0) + 1;
				if (text) shown.push(text);
			});
			return new Promise((done, fail) => worker.on('exit', done).on('error', fail));
		})
	);
	shown.sort((a, b) => a.length - b.length);
	for (const text of shown.slice(0, show)) console.log(text);
	console.table(count);
	if (Object.values(count).some((results) => results.different)) process.exitCode = 1;
} else {
	option('--show');
	const verbose = args.includes('--verbose') && !!args.splice(args.indexOf('--verbose'), 1);
	const sample = +option('--sample', 1);
	const seed = +option('--seed', 1);
	const rounds = +option('--rounds', 2);
	const made_count = +option('--made', 20_000);
	const [svelte, ...inputs] = args;
	const theirs = await import(pathToFileURL(path.resolve(svelte, 'src/compiler/index.js')).href);
	const ours = await import('../npm/src/index.js');

	let files = [];
	for (const input of inputs) {
		if (input.startsWith('@')) files.push(...fs.readFileSync(input.slice(1), 'utf8').split('\n').filter(Boolean));
		else if (!fs.statSync(input).isDirectory()) files.push(path.resolve(input));
		else for (const entry of fs.readdirSync(input, { withFileTypes: true, recursive: true })) {
			if (entry.isFile() && /\.(svelte|js|ts)$/.test(entry.name)) files.push(path.resolve(entry.parentPath, entry.name));
		}
	}
	// Svelte's own tests write there
	files = files.filter((file) => !file.includes('/_output/')).sort().filter((_, i) => i % sample === 0);

	const describe = (print, tree, options) => {
		const calls = [];
		try {
			const { code, map } = print(tree, options?.(calls));
			return { code, map: JSON.stringify(map), url: map.toUrl(), calls };
		} catch (error) {
			return { error: error.message, code: error.code, broken: error instanceof TypeError || error instanceof RangeError, internal: error.name === 'InternalError', calls };
		}
	};

	const compare = (kind, file, tree, options) => {
		const expected = describe(theirs.print, tree, options);
		const actual = describe(ours.print, tree, options);
		// Svelte stops on what it doesn't expect with errors of JavaScript, and we with one of ours
		if (expected.broken) {
			const result = actual.internal ? 'different' : actual.error ? 'neither prints' : 'only we print';
			const text = actual.internal || verbose && !actual.error ? `--- ${file} (${kind})\nSvelte: ${expected.error}\nours:   ${actual.error ?? actual.code}` : undefined;
			return parentPort.postMessage({ kind, result, text });
		}
		const [a, b] = [expected, actual].map((all) => JSON.stringify(all));
		if (a === b) return parentPort.postMessage({ kind, result: expected.error ? 'same error' : 'same' });
		let at = 0;
		while (a[at] === b[at]) at++;
		const around = (text) => text.slice(Math.max(0, at - 100), at + 150);
		parentPort.postMessage({ kind, result: 'different', text: `--- ${file} (${kind}, ${tree.type})\nSvelte: ${around(a)}\nours:   ${around(b)}\n` });
	};

	for (let i = workerData.part; i < made_count; i += workerData.workers) {
		const tree = () => made_tree(random(seed * 1e6 + i));
		compare('made up', `number ${i}`, tree());
		compare('made up, options', `number ${i}`, tree(), (calls) => random_options(random(i), calls));
	}

	const samples = (file) => {
		const text = fs.readFileSync(file, 'utf8');
		if (file.endsWith('.svelte')) return [text];
		return (file.endsWith('.txt') ? text.split(/^=====$/m) : [text]).filter((code) => !code.includes('</script')).map((code) => `<script lang="ts">\n${code}\n</script>`);
	};

	for (const [i, file] of files.entries()) {
		if (i % workerData.workers !== workerData.part) continue;
		for (const [j, source] of samples(file).entries()) {
			const next = random(seed * 1e6 + i * 1e3 + j);
			const parse = () => theirs.parse(source, { modern: true });
			let tree;
			try {
				tree = parse();
			} catch {
				parentPort.postMessage({ kind: 'whole', result: 'does not parse' });
				continue;
			}
			compare('whole', file, tree);
			compare('our tree', file, ours.parse(source, { modern: true }));
			for (let round = 0; round < rounds; round++) {
				const nodes = nodes_of(tree);
				for (let k = 0; k < 5; k++) compare('part', file, nodes[Math.floor(next() * nodes.length)]);
				const state = Math.floor(next() * 1e9);
				compare('options', file, tree, (calls) => random_options(random(state), calls));
				const bare = parse();
				remove_positions(nodes_of(bare), next);
				compare('no positions', file, bare);
				// a new tree each time, because Svelte remembers which nodes were patterns
				const changed = () => {
					const other = parse();
					change(nodes_of(other), random(state));
					return other;
				};
				compare('changed', file, changed());
				compare('changed, options', file, changed(), (calls) => random_options(random(state), calls));
			}
		}
	}
}

/** Numbers from 0 to 1 that depend on the seed only. */
function random(state) {
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function nodes_of(root) {
	const found = new Set();
	const walk = (value) => {
		if (!value || typeof value !== 'object' || found.has(value)) return;
		if (typeof value.type === 'string') found.add(value);
		for (const key in value) if (key !== 'loc' && key !== 'name_loc') walk(value[key]);
	};
	walk(root);
	return [...found];
}

function random_options(next, calls) {
	const options = {};
	if (next() < 0.5) options.indent = ['  ', '', '    ', '--'][Math.floor(next() * 4)];
	const comments = (name) => (node) => {
		calls.push([name, node.type, node.start, node.raw, node.definite]);
		if (next() > 0.03) return next() < 0.5 ? undefined : [];
		return Array.from({ length: 1 + Math.floor(next() * 2) }, () => (next() < 0.4 ? { type: 'Line', value: ' line' } : { type: 'Block', value: next() < 0.3 ? '*\n * several\n * lines\n ' : ' block ' }));
	};
	if (next() < 0.6) options.getLeadingComments = comments('leading');
	if (next() < 0.6) options.getTrailingComments = comments('trailing');
	return options;
}

function remove_positions(nodes, next) {
	const share = next() < 0.5 ? 1 : next();
	const all = next() < 0.5;
	for (const node of nodes) {
		if (next() > share) continue;
		delete node.loc;
		if (!all) continue;
		delete node.start;
		delete node.end;
	}
}

/** Makes a few changes like those of tools, and some that no tool should make. */
function change(nodes, next) {
	const pick = (list) => list[Math.floor(next() * list.length)];
	const is_expression = (node) => /Expression$|^(Identifier|Literal|TemplateLiteral)$/.test(node?.type ?? '');
	const expressions = nodes.filter(is_expression);
	const owner = new Map();
	for (const node of nodes) for (const key in node) if (node[key] && typeof node[key] === 'object') owner.set(node[key], [node, key]);
	/** Whether `node` holds `inner`, which must not be put into it. */
	const holds = (node, inner) => nodes_of(inner).includes(node);

	for (let i = 1 + Math.floor(next() * 4); i > 0; i--) {
		const kind = next();
		const node = pick(nodes);
		if (kind < 0.5 && expressions.length > 1) {
			// an expression in the place of another, which needs other parentheses there
			const [holder, key] = owner.get(pick(expressions)) ?? [];
			const other = next() < 0.5 ? pick(expressions) : made(pick(expressions), next);
			if (holder && !holds(holder, other) && !(holder.type === 'Property' && key === 'key')) holder[key] = other;
		} else if (kind < 0.6) {
			delete node.raw;
		} else if (kind < 0.75) {
			const list = pick(Object.values(node).filter((value) => Array.isArray(value) && value.length > 0).concat([[]]));
			if (next() < 0.5) list.splice(Math.floor(next() * list.length), 1);
			else list.reverse();
		} else if (kind < 0.9) {
			const key = pick(Object.keys(node).filter((key) => key !== 'type'));
			// JavaScript takes an offset of `null` for 0 in some places and for a missing one in others
			if (next() < 0.5 || key === 'start' || key === 'end') delete node[key];
			else node[key] = null;
		} else if (kind < 0.95) {
			for (const key in node) if (typeof node[key] === 'boolean') node[key] = next() < 0.5;
		} else {
			node.type = pick(['Unknown', 'JSXElement', 'TSUnknown', 'Line', 'TSTypeAnnotation', 'Identifier']);
		}
	}
}

/** An expression around another, without positions. */
function made(inner, next) {
	const operators = ['+', '-', '*', '/', '%', '**', '<', '==', '&', '|', '^', '<<', 'in', 'instanceof'];
	const pick = (list) => list[Math.floor(next() * list.length)];
	const other = () => pick([{ type: 'Identifier', name: 'made' }, { type: 'Literal', value: pick(["it's", 1, 1.5, true, null, /a/g, 'a\n"b"']) }]);
	const type = pick([
		'BinaryExpression', 'LogicalExpression', 'UnaryExpression', 'AwaitExpression', 'YieldExpression', 'ConditionalExpression', 'AssignmentExpression', 'SequenceExpression',
		'ArrowFunctionExpression', 'ObjectExpression', 'ClassExpression', 'FunctionExpression', 'MemberExpression', 'CallExpression', 'NewExpression', 'ChainExpression',
		'TaggedTemplateExpression', 'UpdateExpression', 'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSInstantiationExpression',
		'ParenthesizedExpression', 'ImportExpression'
	]);
	const any = { type: 'TSAnyKeyword' };
	const [left, right] = next() < 0.5 ? [inner, other()] : [other(), inner];
	const block = { type: 'BlockStatement', body: next() < 0.5 ? [] : [{ type: 'ExpressionStatement', expression: inner }] };
	return {
		type,
		...{
			BinaryExpression: { left, right, operator: pick(operators) },
			LogicalExpression: { left, right, operator: pick(['&&', '||', '??']) },
			UnaryExpression: { argument: inner, operator: pick(['-', '+', '!', '~', 'typeof', 'void']), prefix: true },
			AwaitExpression: { argument: inner },
			YieldExpression: { argument: inner, delegate: next() < 0.5 },
			ConditionalExpression: { test: left, consequent: right, alternate: other() },
			AssignmentExpression: { left, right, operator: pick(['=', '+=']) },
			SequenceExpression: { expressions: [left, right] },
			ArrowFunctionExpression: { params: [], body: inner, async: next() < 0.5 },
			ObjectExpression: { properties: [{ type: 'Property', kind: 'init', key: { type: 'Identifier', name: pick(['a', '__proto__']) }, value: inner, computed: next() < 0.2, shorthand: next() < 0.2, method: false }] },
			ClassExpression: { id: null, superClass: inner, body: { type: 'ClassBody', body: [{ type: 'PropertyDefinition', key: { type: 'PrivateIdentifier', name: 'a' }, value: inner, static: next() < 0.5, computed: false }] } },
			FunctionExpression: { id: null, params: [{ type: 'AssignmentPattern', left: { type: 'Identifier', name: 'a' }, right: inner }], body: block, generator: next() < 0.5 },
			MemberExpression: { object: left, property: right, computed: true, optional: next() < 0.3 },
			CallExpression: { callee: left, arguments: [right, other()], optional: next() < 0.3 },
			NewExpression: { callee: left, arguments: [right] },
			ChainExpression: { expression: { type: 'MemberExpression', object: inner, property: { type: 'Identifier', name: 'a' }, optional: true } },
			TaggedTemplateExpression: { tag: left, quasi: { type: 'TemplateLiteral', expressions: [right], quasis: [{ type: 'TemplateElement', value: { raw: 'a\n' } }, { type: 'TemplateElement', value: { raw: '' } }] } },
			UpdateExpression: { argument: inner, operator: '++', prefix: next() < 0.5 },
			TSAsExpression: { expression: inner, typeAnnotation: any },
			TSSatisfiesExpression: { expression: inner, typeAnnotation: any },
			TSNonNullExpression: { expression: inner },
			TSTypeAssertion: { expression: inner, typeAnnotation: any },
			TSInstantiationExpression: { expression: inner, typeArguments: { type: 'TSTypeParameterInstantiation', params: [any, any] } },
			ParenthesizedExpression: { expression: inner },
			ImportExpression: { source: inner }
		}[type]
	};
}

/** A component with a random program and comments. The places of nodes are in no order. */
function made_tree(next) {
	const pick = (...values) => values[Math.floor(next() * values.length)];
	const flag = (share = 0.3) => next() < share;
	const placed = pick(0, 0.3, 0.9, 1);
	// A block can't end in column 0. Svelte would map its brace to column -1, which we leave out.
	const place = () => ({ line: 1 + Math.floor(next() * 6), column: 1 + Math.floor(next() * 30) });
	const node = (type, fields) => {
		const start = Math.floor(next() * 100);
		return { type, ...fields, ...(flag(placed) && { start, end: start + 5, loc: { start: place(), end: place() } }) };
	};
	const maybe = (make, share = 0.4) => (flag(share) ? make() : pick(null, undefined));
	const list = (make, most = 3) => Array.from({ length: Math.floor(next() * (most + 1)) }, make);

	let depth = 0;
	/** One of several nodes, or a small one when it gets deep. */
	const choose = (kinds, leaf) => {
		if (depth > 5 || flag(0.2)) return leaf();
		depth++;
		const type = pick(...Object.keys(kinds));
		const made = node(type, kinds[type]());
		depth--;
		return made;
	};

	const word = () => pick('a', 'b', 'c', 'someLongerName', 'another');
	const name = () => node('Identifier', { name: word() });
	const text = () => node('Literal', { value: word(), raw: pick(undefined, '"raw"') });
	const quasis = (count) => Array.from({ length: count + 1 }, () => ({ type: 'TemplateElement', value: { raw: pick('', 'x', 'a\nb'), cooked: '' } }));
	const key = () => pick(name, name, text, () => node('PrivateIdentifier', { name: word() }))();
	const access = () => pick(undefined, undefined, 'public', 'private', 'protected');
	const decorators = () => maybe(() => list(() => node('Decorator', { expression: flag() ? expression() : pick(name(), node('CallExpression', { callee: name(), arguments: [] }), node('MemberExpression', { object: name(), property: name() })) }), 2));
	const annotation = () => node('TSTypeAnnotation', { typeAnnotation: type() });
	const type_arguments = () => node('TSTypeParameterInstantiation', { params: list(type) });
	const type_parameters = () => node('TSTypeParameterDeclaration', { params: list(type_parameter) });
	const type_parameter = () => node('TSTypeParameter', { name: flag() ? name() : word(), const: flag(), in: flag(), out: flag(), constraint: maybe(type), default: maybe(type) });
	/** Parameters and a result, with the names of either parser. */
	const signature = () => (flag(0.5) ? { typeParameters: maybe(type_parameters), parameters: list(pattern), typeAnnotation: maybe(annotation) } : { typeParameters: maybe(type_parameters), params: list(pattern), returnType: maybe(annotation) });
	const body = (make = statement) => node('BlockStatement', { body: list(make) });
	const callable = () => ({ id: maybe(name), params: list(pattern), body: body(), async: flag(), generator: flag(), typeParameters: maybe(type_parameters), returnType: maybe(annotation) });
	const member = () => ({ key: key(), computed: flag(), static: flag(), override: flag(), abstract: flag(), accessibility: access(), optional: flag(), decorators: decorators() });
	const field = () => ({ ...member(), value: maybe(expression), typeAnnotation: maybe(annotation), declare: flag(), readonly: flag(), definite: flag(), accessor: flag() });
	const method = () => ({ ...member(), kind: pick('method', 'get', 'set', 'constructor'), typeParameters: maybe(type_parameters), value: node('FunctionExpression', { ...callable(), body: maybe(body, 0.8) }) });
	const klass = () => ({
		id: maybe(name), typeParameters: maybe(type_parameters), superClass: maybe(expression), superTypeParameters: maybe(type_arguments), superTypeArguments: maybe(type_arguments),
		implements: maybe(() => list(() => node(pick('TSClassImplements', 'TSExpressionWithTypeArguments', 'TSInterfaceHeritage'), { expression: name(), typeArguments: maybe(type_arguments) }))),
		abstract: flag(), declare: flag(), decorators: decorators(),
		body: node('ClassBody', { body: list(() => {
			const kind = pick('MethodDefinition', 'TSAbstractMethodDefinition', 'PropertyDefinition', 'TSAbstractPropertyDefinition', 'AccessorProperty', 'TSAbstractAccessorProperty', 'StaticBlock', 'TSIndexSignature');
			if (kind === 'StaticBlock') return node(kind, { body: list(statement) });
			if (kind === 'TSIndexSignature') return node(kind, { parameters: [pattern()], typeAnnotation: annotation(), readonly: flag() });
			return node(kind, kind.endsWith('MethodDefinition') ? method() : field());
		}) })
	});
	const typed = () => ({ optional: flag(), typeAnnotation: maybe(annotation), decorators: decorators() });
	const property = (make) => node('Property', { kind: pick('init', 'init', 'get', 'set'), method: flag(), shorthand: flag(), computed: flag(), key: flag() ? node('Identifier', { name: '__proto__' }) : key(), value: make() });
	const declaration = () => node('VariableDeclaration', { kind: pick('let', 'const', 'using'), declare: flag(), declarations: [declarator(), ...list(declarator, 2)] });
	const declarator = () => node('VariableDeclarator', { id: pattern(), init: maybe(expression), definite: flag() });
	const module_name = () => (flag() ? text() : name());

	const pattern = () => choose({
		Identifier: () => ({ name: word(), definite: flag(0.1), ...typed() }),
		AssignmentPattern: () => ({ left: pattern(), right: expression(), decorators: decorators() }),
		ArrayPattern: () => ({ elements: list(() => maybe(pattern, 0.8) ?? null), ...typed() }),
		ObjectPattern: () => ({ properties: list(() => (flag() ? node('RestElement', { argument: pattern() }) : property(pattern))), ...typed() }),
		RestElement: () => ({ argument: pattern(), typeAnnotation: maybe(annotation) }),
		TSParameterProperty: () => ({ parameter: pattern(), accessibility: access(), readonly: flag(), override: flag(), decorators: decorators() })
	}, name);

	const expression = () => choose({
		ArrayExpression: () => ({ elements: list(() => maybe(expression, 0.8) ?? null) }),
		ObjectExpression: () => ({ properties: list(() => (flag() ? node('SpreadElement', { argument: expression() }) : property(flag() ? () => node('FunctionExpression', callable()) : expression))) }),
		ArrowFunctionExpression: () => ({ ...callable(), body: flag() ? body() : expression() }),
		FunctionExpression: callable,
		ClassExpression: klass,
		AssignmentExpression: () => ({ left: flag() ? pattern() : expression(), right: expression(), operator: pick('=', '??=') }),
		AwaitExpression: () => ({ argument: expression() }),
		YieldExpression: () => ({ argument: maybe(expression), delegate: flag() }),
		BinaryExpression: () => ({ left: expression(), right: expression(), operator: pick('+', '-', '**', '*', '%', 'in', '&', '<') }),
		LogicalExpression: () => ({ left: expression(), right: expression(), operator: pick('&&', '||', '??') }),
		ConditionalExpression: () => ({ test: expression(), consequent: expression(), alternate: expression() }),
		SequenceExpression: () => ({ expressions: list(expression) }),
		ParenthesizedExpression: () => ({ expression: expression() }),
		MemberExpression: () => ({ object: expression(), property: expression(), computed: flag(), optional: flag() }),
		CallExpression: () => ({ callee: expression(), arguments: list(expression), optional: flag(), typeArguments: maybe(type_arguments) }),
		NewExpression: () => ({ callee: expression(), arguments: list(expression), typeArguments: maybe(type_arguments) }),
		ChainExpression: () => ({ expression: expression() }),
		ImportExpression: () => ({ source: expression(), options: maybe(expression), arguments: maybe(() => list(expression)), phase: pick(null, undefined, 'defer') }),
		MetaProperty: () => ({ meta: name(), property: name() }),
		TaggedTemplateExpression: () => ({ tag: expression(), typeArguments: maybe(type_arguments), quasi: node('TemplateLiteral', { expressions: [], quasis: quasis(0) }) }),
		TemplateLiteral: () => { const expressions = list(expression); return { expressions, quasis: quasis(expressions.length) }; },
		UnaryExpression: () => ({ argument: expression(), operator: pick('-', '+', '!', 'typeof', 'delete') }),
		UpdateExpression: () => ({ argument: expression(), operator: pick('++', '--'), prefix: flag() }),
		TSAsExpression: () => ({ expression: expression(), typeAnnotation: type() }),
		TSSatisfiesExpression: () => ({ expression: expression(), typeAnnotation: type() }),
		TSTypeAssertion: () => ({ expression: expression(), typeAnnotation: type() }),
		TSNonNullExpression: () => ({ expression: expression() }),
		TSInstantiationExpression: () => ({ expression: expression(), typeArguments: type_arguments() }),
		Literal: () => pick({ value: 1 }, { value: 5n }, { value: null, bigint: '7' }, { value: /a/ }, { value: "it's" }, { value: true }, {}),
		Super: () => ({}),
		ThisExpression: () => ({})
	}, name);

	const type = () => choose({
		...Object.fromEntries(['Any', 'BigInt', 'Boolean', 'Intrinsic', 'Never', 'Null', 'Number', 'Object', 'String', 'Symbol', 'Undefined', 'Unknown', 'Void'].map((kind) => [`TS${kind}Keyword`, () => ({})])),
		TSThisType: () => ({}),
		TSArrayType: () => ({ elementType: type() }),
		TSConditionalType: () => ({ checkType: type(), extendsType: type(), trueType: type(), falseType: type() }),
		TSConstructorType: () => ({ ...signature(), typeAnnotation: annotation(), abstract: flag() }),
		TSFunctionType: () => ({ ...signature(), [pick('typeAnnotation', 'returnType')]: annotation() }),
		TSImportType: () => ({ [pick('source', 'argument')]: text(), options: maybe(expression), qualifier: maybe(name), typeArguments: maybe(type_arguments) }),
		TSIndexedAccessType: () => ({ objectType: type(), indexType: type() }),
		TSInferType: () => ({ typeParameter: type_parameter() }),
		TSIntersectionType: () => ({ types: list(type) }),
		TSUnionType: () => ({ types: list(type) }),
		TSJSDocNullableType: () => ({ typeAnnotation: type(), postfix: flag() }),
		TSLiteralType: () => ({ literal: expression() }),
		TSMappedType: () => ({
			...(flag(0.5) ? { key: flag() ? word() : name(), constraint: type() } : { typeParameter: type_parameter() }),
			readonly: pick(undefined, true, '+', '-'), optional: pick(undefined, false, true, '+', '-'), nameType: maybe(type), typeAnnotation: maybe(type)
		}),
		TSNamedTupleMember: () => ({ label: name(), optional: flag(), elementType: type() }),
		TSOptionalType: () => ({ typeAnnotation: type() }),
		TSParenthesizedType: () => ({ typeAnnotation: type() }),
		TSQualifiedName: () => ({ left: name(), right: name() }),
		TSRestType: () => ({ typeAnnotation: type() }),
		TSTemplateLiteralType: () => { const types = list(type); return { types, quasis: quasis(types.length) }; },
		TSTupleType: () => ({ elementTypes: list(type) }),
		TSTypeLiteral: () => ({ members: list(type_member) }),
		TSTypeOperator: () => ({ operator: pick('keyof', 'unique', 'readonly'), typeAnnotation: maybe(type, 0.9) }),
		TSTypePredicate: () => ({ asserts: flag(), parameterName: maybe(name, 0.9), typeAnnotation: maybe(annotation) }),
		TSTypeQuery: () => ({ exprName: name(), typeArguments: maybe(type_arguments) }),
		TSTypeReference: () => ({ typeName: name(), typeArguments: maybe(type_arguments) })
	}, name);

	const type_member = () => choose({
		TSPropertySignature: () => ({ key: key(), computed: flag(), readonly: flag(), optional: flag(), typeAnnotation: maybe(annotation) }),
		TSMethodSignature: () => ({ key: key(), computed: flag(), optional: flag(), kind: pick('method', 'get', 'set'), ...signature() }),
		TSCallSignatureDeclaration: signature,
		TSConstructSignatureDeclaration: signature,
		TSIndexSignature: () => ({ parameters: [pattern()], typeAnnotation: annotation(), readonly: flag() })
	}, () => node('TSPropertySignature', { key: name() }));

	const enum_members = () => list(() => node('TSEnumMember', { id: key(), initializer: maybe(expression) }));
	const attributes = () => pick({}, { attributes: [] }, { [pick('attributes', 'assertions')]: [node('ImportAttribute', { key: name(), value: text() })] });
	const statement = () => choose({
		ExpressionStatement: () => ({ expression: flag() ? text() : expression(), directive: pick(undefined, undefined, 'use strict') }),
		BlockStatement: () => ({ body: list(statement) }),
		EmptyStatement: () => ({}),
		DebuggerStatement: () => ({}),
		VariableDeclaration: () => { const { type: _, ...fields } = declaration(); return fields; },
		FunctionDeclaration: callable,
		ClassDeclaration: klass,
		IfStatement: () => ({ test: expression(), consequent: statement(), alternate: maybe(statement) }),
		ForStatement: () => ({ init: maybe(() => (flag() ? expression() : declaration())), test: maybe(expression), update: maybe(expression), body: statement() }),
		ForInStatement: () => ({ left: flag() ? pattern() : declaration(), right: expression(), body: statement() }),
		ForOfStatement: () => ({ left: flag() ? pattern() : declaration(), right: expression(), body: statement(), await: flag() }),
		WhileStatement: () => ({ test: expression(), body: statement() }),
		DoWhileStatement: () => ({ test: expression(), body: statement() }),
		WithStatement: () => ({ object: expression(), body: statement() }),
		LabeledStatement: () => ({ label: name(), body: statement() }),
		BreakStatement: () => ({ label: maybe(name) }),
		ContinueStatement: () => ({ label: maybe(name) }),
		ReturnStatement: () => ({ argument: maybe(expression, 0.8) }),
		ThrowStatement: () => ({ argument: expression() }),
		SwitchStatement: () => ({ discriminant: expression(), cases: list(() => node('SwitchCase', { test: maybe(expression, 0.7), consequent: list(statement) })) }),
		TryStatement: () => ({ block: body(), handler: maybe(() => node('CatchClause', { param: maybe(pattern), body: body() }), 0.8), finalizer: maybe(body) }),
		ImportDeclaration: () => ({
			source: text(), importKind: pick(undefined, 'type', 'value'), phase: pick(undefined, undefined, 'source'), ...attributes(),
			specifiers: list(() => node(pick('ImportSpecifier', 'ImportSpecifier', 'ImportDefaultSpecifier', 'ImportNamespaceSpecifier'), { local: name(), imported: module_name(), importKind: pick(undefined, 'type') }))
		}),
		ExportAllDeclaration: () => ({ source: text(), exported: maybe(module_name), exportKind: pick(undefined, 'type'), ...attributes() }),
		ExportNamedDeclaration: () => ({
			declaration: maybe(statement), source: maybe(text), exportKind: pick(undefined, 'type'), ...attributes(),
			specifiers: list(() => node('ExportSpecifier', { local: module_name(), exported: module_name(), exportKind: pick(undefined, 'type') }))
		}),
		ExportDefaultDeclaration: () => ({ declaration: flag() ? statement() : expression() }),
		TSDeclareFunction: () => ({ ...callable(), body: undefined, declare: flag() }),
		TSEnumDeclaration: () => ({ id: name(), const: flag(), declare: flag(), ...(flag(0.5) ? { members: enum_members() } : { body: node('TSEnumBody', { members: enum_members() }) }) }),
		TSExportAssignment: () => ({ expression: expression() }),
		TSImportEqualsDeclaration: () => ({ id: name(), importKind: pick(undefined, 'type'), moduleReference: flag() ? name() : node('TSExternalModuleReference', { expression: text() }) }),
		TSInterfaceDeclaration: () => ({
			id: name(), declare: flag(), typeParameters: maybe(type_parameters), body: node('TSInterfaceBody', { body: list(type_member) }),
			extends: maybe(() => list(() => node(pick('TSInterfaceHeritage', 'TSExpressionWithTypeArguments'), { expression: name(), typeArguments: maybe(type_arguments), typeParameters: maybe(type_arguments) })))
		}),
		TSModuleDeclaration: () => {
			let inner = maybe(() => node('TSModuleBlock', { body: list(statement) }), 0.8);
			if (flag()) inner = node('TSModuleDeclaration', { id: name(), body: inner });
			return { id: module_name(), global: flag(0.1), kind: pick(undefined, 'module', 'namespace'), declare: flag(), body: inner };
		},
		TSNamespaceExportDeclaration: () => ({ id: name() }),
		TSTypeAliasDeclaration: () => ({ id: name(), declare: flag(), typeParameters: maybe(type_parameters), typeAnnotation: type() })
	}, () => node('ExpressionStatement', { expression: name() }));

	const comments = list(() => {
		const line = flag();
		const start = Math.floor(next() * 100);
		return { type: line ? 'Line' : 'Block', value: line ? ' line' : pick(' block ', '* @type {a} ', '*\n * @type {a}\n ', '\n'), start, end: start + 5, ...(flag(0.95) && { loc: { start: place(), end: place() } }) };
	}, 6);
	if (flag(0.8)) comments.sort((a, b) => (a.loc && b.loc ? a.loc.start.line - b.loc.start.line || a.loc.start.column - b.loc.start.column : 0));
	const program = node('Program', { body: list(statement, 5) });
	return {
		type: 'Root',
		comments,
		options: null,
		module: null,
		instance: { type: 'Script', attributes: [], content: program },
		fragment: { type: 'Fragment', nodes: list(() => ({ type: 'ExpressionTag', expression: expression() }), 2) },
		css: null
	};
}
