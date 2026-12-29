// Runs inside of VS Code.
const assert = require('node:assert');
const path = require('node:path');
const vscode = require('vscode');

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function until(what, test) {
	for (let i = 0; i < 300; i++) {
		const found = await test();
		if (found) return found;
		await sleep(100);
	}
	throw new Error(`${what} did not come`);
}

const problems = (document) => vscode.languages.getDiagnostics(document.uri).filter((item) => item.severity <= vscode.DiagnosticSeverity.Warning);
const code = (item) => item.code?.value ?? item.code;
const at = (document, text) => document.positionAt(document.getText().indexOf(text) + 1);

exports.run = async () => {
	const folder = vscode.workspace.workspaceFolders[0].uri.fsPath;
	const open = async (name) => {
		const document = await vscode.workspace.openTextDocument(path.join(folder, 'src', name));
		await vscode.window.showTextDocument(document);
		return document;
	};

	const parent = await open('Parent.svelte');
	assert.equal(parent.languageId, 'svelte');
	await until('the problems of the parent', () => problems(parent).length === 8);
	assert.ok(problems(parent).some((item) => item.message.includes("Property 'points' is missing")), 'a prop of the component with Blood is missing');
	console.log('right: a parent knows the props of a component with Blood');

	const [hover] = await vscode.commands.executeCommand('vscode.executeHoverProvider', parent.uri, at(parent, 'Typed'));
	assert.match(hover.contents.map((part) => part.value).join('\n'), /Typed/);
	const [target] = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', parent.uri, at(parent, 'Typed'));
	assert.equal(path.basename((target.targetUri ?? target.uri).fsPath), 'Typed.svelte');
	console.log('right: hover and definition');

	const typed = await open('Typed.svelte');
	const tokens = await until('the colours', async () => {
		const found = await vscode.commands.executeCommand('_workbench.captureSyntaxTokens', typed.uri);
		return found?.length > 10 && found;
	});
	const scopes = (text) => tokens.find((token) => token.c === text || token.c.trim() === text)?.t ?? '';
	assert.match(scopes('struct'), /source\.blood/);
	assert.match(scopes('i64'), /source\.blood/);
	assert.match(scopes('onclick'), /attribute-name\.svelte/);
	assert.match(scopes('button'), /entity\.name\.tag/);
	console.log('right: Blood has its colours');

	const symbols = await until('the outline', async () => (await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', typed.uri))?.length && (await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', typed.uri)));
	assert.deepEqual(symbols.map((item) => item.name), ['script', 'button']);
	const folds = await vscode.commands.executeCommand('vscode.executeFoldingRangeProvider', typed.uri);
	assert.ok(folds.length >= 2);
	console.log('right: outline and folding');

	const [known] = await vscode.commands.executeCommand('vscode.executeHoverProvider', typed.uri, at(typed, 'points.len'));
	assert.match(known.contents.map((part) => part.value).join('\n'), /points: Vec<Point>/);
	const typing = vscode.window.activeTextEditor;
	const place = typed.getText().indexOf('.len()}');
	await typing.edit((edit) => edit.insert(typed.positionAt(place + 4), 'gth'));
	const [wrong] = await until('the problem of Blood', () => problems(typed).length === 1 && problems(typed));
	assert.match(wrong.message, /no method `.length` on `std.Vec<Point>`/);
	console.log(`right: types in Blood code: ${wrong.message}`);
	await vscode.commands.executeCommand('workbench.action.files.revert');

	const warned = await open('Counter.svelte');
	const end = () => warned.positionAt(warned.getText().length);
	const type = async (text) => {
		await vscode.window.activeTextEditor.edit((edit) => edit.insert(end(), text));
		vscode.window.activeTextEditor.selection = new vscode.Selection(end(), end());
	};
	await type('\n<img src="a.png">\n');
	await until('a warning', () => problems(warned).some((item) => code(item) === 'a11y_missing_attribute'));
	const missing = problems(warned).find((item) => code(item) === 'a11y_missing_attribute');
	const ignore = await until('the quick fix', async () => (await vscode.commands.executeCommand('vscode.executeCodeActionProvider', warned.uri, missing.range)).find((item) => item.title === 'Ignore a11y_missing_attribute here'));
	await vscode.workspace.applyEdit(ignore.edit);
	await until('the warning to go away', () => !problems(warned).some((item) => code(item) === 'a11y_missing_attribute'));
	console.log('right: a quick fix');
	const abbreviations = async () => (await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', warned.uri, end())).items.filter((item) => item.detail === 'Emmet Abbreviation');
	await type('ul>li.a*2');
	const [abbreviation] = await until('Emmet', async () => (await abbreviations()).length && abbreviations());
	assert.equal((abbreviation.insertText.value.match(/<li class="a">/g) ?? []).length, 2);
	await type('\n{count.a');
	assert.deepEqual(await abbreviations(), []);
	await type('}');
	console.log('right: Emmet');
	await type('\n<section class="a"');
	await vscode.commands.executeCommand('type', { text: '>' });
	await until('the end of the tag', () => warned.getText().endsWith('<section class="a"></section>'));
	await vscode.commands.executeCommand('type', { text: 'x' });
	assert.ok(warned.getText().endsWith('<section class="a">x</section>'));
	console.log('right: a tag gets its end');
	await vscode.commands.executeCommand('workbench.action.files.revert');

	const counter = await open('Counter.svelte');
	await until('a component without problems', () => problems(counter).length === 0);
	const editor = vscode.window.activeTextEditor;
	await editor.edit((edit) => edit.insert(counter.positionAt(counter.getText().length), '\n{#await count}{/await}\n'));
	await until('the problem in Blood', () => problems(counter).length === 1);
	console.log(`right: a problem in a component with Blood while it is typed: ${code(problems(counter)[0])}`);
	await editor.edit((edit) => edit.insert(counter.positionAt(counter.getText().length), '{#'));
	const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', counter.uri, counter.positionAt(counter.getText().length));
	assert.ok(['if', 'each', 'snippet'].every((label) => list.items.some((item) => item.label === label)));
	console.log('right: blocks are completed');
	await vscode.commands.executeCommand('workbench.action.files.revert');

	await vscode.commands.executeCommand('runes.restart');
	await until('the problems after a restart', () => problems(parent).length === 8);
	console.log('right: it starts again');
	if (process.env.STAY) await sleep(Number(process.env.STAY));
};
