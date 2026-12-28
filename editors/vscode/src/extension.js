// Starts `runes lsp` for Svelte components, and hands on what it says.
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const { LanguageClient } = require('vscode-languageclient/node');
const { doComplete } = require('@vscode/emmet-helper');

/** @type {LanguageClient | undefined} */
let client;

function command() {
	const settings = vscode.workspace.getConfiguration('runes');
	const args = ['lsp'];
	if (settings.get('typescript')) args.push('--typescript', settings.get('typescript'));
	if (settings.get('blood')) args.push('--blood', settings.get('blood'));
	const warnings = Object.entries(settings.get('compilerWarnings') ?? {}).map(([code, level]) => `${code}:${level}`);
	if (warnings.length) args.push('--compiler-warnings', warnings.join(','));
	const chosen = settings.get('path') || 'runes';
	return start_with(chosen === 'runes' ? (in_project() ?? chosen) : chosen, args);
}

/** The program that npm installed into the project, seen from the open component and the folders of the window. */
function in_project() {
	const files = [vscode.window.activeTextEditor?.document, ...vscode.workspace.textDocuments].filter((document) => document?.uri.scheme === 'file' && document.languageId === 'svelte');
	const folders = [...files.map(({ uri }) => path.dirname(uri.fsPath)), ...(vscode.workspace.workspaceFolders ?? []).filter(({ uri }) => uri.scheme === 'file').map(({ uri }) => uri.fsPath)];
	const name = process.platform === 'win32' ? 'runes.cmd' : 'runes';
	for (let folder of folders) {
		for (;;) {
			const file = path.join(folder, 'node_modules', '.bin', name);
			if (fs.existsSync(file)) return file;
			if (path.dirname(folder) === folder) break;
			folder = path.dirname(folder);
		}
	}
}

/** On Windows, npm puts a `.cmd` file there, which only a shell can start. */
function start_with(command, args) {
	if (process.platform !== 'win32') return { command, args };
	const folders = /[\\/]/.test(command) ? [''] : (process.env.PATH ?? '').split(path.delimiter);
	const found = folders.flatMap((folder) => ['', '.exe', '.cmd', '.bat'].map((ending) => path.join(folder, command + ending))).find((file) => /\.(exe|cmd|bat)$/i.test(file) && fs.existsSync(file));
	if (!found || /\.exe$/i.test(found)) return { command: found ?? command, args };
	return { command: `"${found}"`, args: args.map((word) => `"${word}"`), options: { shell: true } };
}

async function start() {
	const server = command();
	client = new LanguageClient('runes', 'Blood Runes', server, {
		// Scripts are there because components use them, also before they are saved. The server leaves hovers and
		// problems in them to VS Code, and only adds the places in components.
		documentSelector: ['svelte', 'typescript', 'javascript'].map((language) => ({ scheme: 'file', language }))
	});
	try {
		await client.start();
	} catch (error) {
		client = undefined;
		const missing = /ENOENT/.test(String(error));
		const choice = await vscode.window.showErrorMessage(missing ? `The program "${server.command}" was not found. Add it to your project with: npm install --save-dev @blood-runes/cli tsrs` : `Blood Runes can't be started: ${error}`, ...(missing ? ['How to install it', 'Settings'] : []));
		if (choice === 'How to install it') vscode.env.openExternal(vscode.Uri.parse('https://runes.vibes.dev/docs/command/#install-it'));
		if (choice === 'Settings') vscode.commands.executeCommand('workbench.action.openSettings', 'runes.path');
	}
}

/** Emmet in markup and styles. VS Code's own would also offer it in every expression. */
const emmet = {
	async provideCompletionItems(document, position) {
		const syntax = await client?.sendRequest('runes/syntax', { textDocument: { uri: document.uri.toString() }, position }).catch(() => null);
		const settings = vscode.workspace.getConfiguration('emmet', document);
		if (!syntax || settings.get('showExpandedAbbreviation') === 'never') return;
		const list = doComplete(document, position, syntax, { preferences: settings.get('preferences'), syntaxProfiles: settings.get('syntaxProfiles'), variables: settings.get('variables'), showExpandedAbbreviation: 'always', showSuggestionsAsSnippets: settings.get('showSuggestionsAsSnippets') });
		const items = (list?.items ?? []).map((found) => {
			const { start, end } = found.textEdit.range;
			const item = new vscode.CompletionItem(found.label, vscode.CompletionItemKind.Snippet);
			Object.assign(item, { detail: found.detail, filterText: found.filterText, sortText: found.sortText, insertText: new vscode.SnippetString(found.textEdit.newText), range: new vscode.Range(start.line, start.character, end.line, end.character) });
			if (typeof found.documentation === 'string') item.documentation = new vscode.MarkdownString().appendCodeblock(found.documentation, syntax);
			return item;
		});
		return new vscode.CompletionList(items, true);
	}
};

/** Adds the end of a tag when its `>` is typed. */
async function closeTag({ document, contentChanges: [change], reason }) {
	const editor = vscode.window.activeTextEditor;
	if (!client || !change?.text.endsWith('>') || reason !== undefined || document.languageId !== 'svelte' || editor?.document !== document || editor.selections.length > 1) return;
	const position = document.positionAt(change.rangeOffset + change.text.length);
	const { version } = document;
	// The client hears of the change after this function does.
	await new Promise((resolve) => setTimeout(resolve));
	const text = await client?.sendRequest('runes/closeTag', { textDocument: { uri: document.uri.toString() }, position }).catch(() => null);
	// Someone who types on has gone past it.
	if (text && document.version === version) await editor.insertSnippet(new vscode.SnippetString(`$0${text}`), position, { undoStopBefore: false, undoStopAfter: true });
}

async function stop() {
	const old = client;
	client = undefined;
	await old?.stop();
}

/** The official extension would show the same problems again, and report Blood as broken JavaScript. */
function warnAboutOthers() {
	if (!vscode.extensions.getExtension('svelte.svelte-vscode')) return;
	vscode.window.showWarningMessage('The extension "Svelte for VS Code" is active as well, so problems show up twice. Disable one of the two for this workspace.', 'Show extensions').then((choice) => {
		if (choice) vscode.commands.executeCommand('workbench.extensions.search', 'svelte.svelte-vscode');
	});
}

exports.activate = async (context) => {
	context.subscriptions.push(
		vscode.workspace.onDidChangeTextDocument(closeTag),
		vscode.languages.registerCompletionItemProvider({ scheme: 'file', language: 'svelte' }, emmet, ...'!.}:*$]/>0123456789'),
		vscode.commands.registerCommand('runes.restart', async () => {
			await stop();
			await start();
		}),
		vscode.workspace.onDidChangeConfiguration(async (event) => {
			if (!event.affectsConfiguration('runes')) return;
			await stop();
			await start();
		})
	);
	warnAboutOthers();
	await start();
};

exports.deactivate = stop;
