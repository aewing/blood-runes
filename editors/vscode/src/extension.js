// Starts `runes lsp` for Svelte components, and hands on what it says.
const vscode = require('vscode');
const { LanguageClient } = require('vscode-languageclient/node');

/** @type {LanguageClient | undefined} */
let client;

function command() {
	const settings = vscode.workspace.getConfiguration('runes');
	const args = ['lsp'];
	if (settings.get('typescript')) args.push('--typescript', settings.get('typescript'));
	const warnings = Object.entries(settings.get('compilerWarnings') ?? {}).map(([code, level]) => `${code}:${level}`);
	if (warnings.length) args.push('--compiler-warnings', warnings.join(','));
	return { command: settings.get('path') || 'runes', args };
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
		const choice = await vscode.window.showErrorMessage(missing ? `The program "${server.command}" was not found. Install it, and set "runes.path" if it isn't on your PATH.` : `Blood Runes can't be started: ${error}`, ...(missing ? ['How to install it', 'Settings'] : []));
		if (choice === 'How to install it') vscode.env.openExternal(vscode.Uri.parse('https://runes.vibes.dev/docs/command/#install-it'));
		if (choice === 'Settings') vscode.commands.executeCommand('workbench.action.openSettings', 'runes.path');
	}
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
