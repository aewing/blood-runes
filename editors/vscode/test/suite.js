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

	const counter = await open('Counter.svelte');
	assert.deepEqual(problems(counter), []);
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
