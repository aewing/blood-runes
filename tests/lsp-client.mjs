// A client for language servers over standard input and output, for tests and measurements.
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export class Client {
	#next = 1;
	#pending = new Map();
	#input = Buffer.alloc(0);
	#listeners = new Set();
	diagnostics = new Map();
	log = [];

	constructor(command, args, { cwd, env = process.env, settings = {}, handlers = {}, folders = [cwd] } = {}) {
		this.cwd = cwd;
		this.settings = settings;
		this.folders = folders;
		this.handlers = handlers;
		this.child = spawn(command, args, { cwd, env });
		this.child.stdout.on('data', (part) => this.#read(part));
		this.errors = '';
		this.child.stderr.setEncoding('utf8').on('data', (part) => (this.errors += part));
		this.closed = new Promise((resolve) => this.child.on('close', (code, signal) => resolve(code ?? signal)));
		this.child.stdin.on('error', () => {});
		this.closed.then((code) => {
			this.ended = code;
			for (const { reject, method } of this.#pending.values()) reject(new Error(`${method}: the server ended with ${code}\n${this.errors}`));
			this.#pending.clear();
		});
	}

	#read(part) {
		this.#input = Buffer.concat([this.#input, part]);
		for (;;) {
			const end = this.#input.indexOf('\r\n\r\n');
			if (end < 0) return;
			const length = Number(/content-length: *(\d+)/i.exec(this.#input.subarray(0, end).toString())[1]);
			if (this.#input.length < end + 4 + length) return;
			const message = JSON.parse(this.#input.subarray(end + 4, end + 4 + length).toString());
			this.#input = this.#input.subarray(end + 4 + length);
			this.#take(message);
		}
	}

	#take(message) {
		if (message.method === undefined) {
			const waiting = this.#pending.get(message.id);
			this.#pending.delete(message.id);
			if (message.error) waiting?.reject(Object.assign(new Error(`${waiting.method}: ${message.error.message}`), { code: message.error.code }));
			else waiting?.resolve(message.result);
			return;
		}
		if (message.id !== undefined) {
			let result = null;
			if (this.handlers[message.method]) result = this.handlers[message.method](message.params);
			else if (message.method === 'workspace/configuration') result = message.params.items.map(({ section }) => (section ? (section.split('.').reduce((at, key) => at?.[key], this.settings) ?? null) : this.settings));
			else if (message.method === 'workspace/applyEdit') result = { applied: true };
			this.#send({ jsonrpc: '2.0', id: message.id, result });
		}
		if (message.method === 'textDocument/publishDiagnostics') this.diagnostics.set(message.params.uri, { ...message.params, at: performance.now() });
		if (message.method === 'window/logMessage' || message.method === 'window/showMessage') this.log.push(message.params.message);
		for (const listener of this.#listeners) listener(message);
	}

	#send(message) {
		const body = Buffer.from(JSON.stringify(message));
		this.child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
		this.child.stdin.write(body);
	}

	request(method, params) {
		if (this.ended !== undefined) return Promise.reject(new Error(`${method}: the server ended with ${this.ended}\n${this.errors}`));
		const id = this.#next++;
		const answer = new Promise((resolve, reject) => this.#pending.set(id, { resolve, reject, method }));
		answer.id = id;
		this.#send({ jsonrpc: '2.0', id, method, params });
		return answer;
	}

	notify(method, params) {
		this.#send({ jsonrpc: '2.0', method, params });
	}

	/** Resolves with the next message for which `test` gives something. */
	next(test, milliseconds = 30000) {
		return new Promise((resolve, reject) => {
			const stop = () => {
				clearTimeout(timer);
				this.#listeners.delete(listener);
			};
			const listener = (message) => {
				const found = test(message);
				if (found) stop(), resolve(found);
			};
			const timer = setTimeout(() => (stop(), reject(new Error(`nothing came for ${milliseconds} ms`))), milliseconds);
			this.#listeners.add(listener);
		});
	}

	async start({ capabilities = {}, initializationOptions } = {}) {
		const uri = pathToFileURL(this.cwd).href;
		const result = await this.request('initialize', {
			processId: process.pid,
			rootUri: uri,
			workspaceFolders: this.folders.map((folder) => ({ uri: pathToFileURL(folder).href, name: 'project' })),
			initializationOptions,
			capabilities: {
				workspace: { configuration: true, workspaceFolders: true, didChangeWatchedFiles: { dynamicRegistration: true }, workspaceEdit: { documentChanges: true } },
				window: { workDoneProgress: false },
				textDocument: {
					publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] }, versionSupport: true },
					hover: { contentFormat: ['markdown', 'plaintext'] },
					completion: { completionItem: { snippetSupport: true, labelDetailsSupport: true, documentationFormat: ['markdown'], resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] } }, contextSupport: true },
					rename: { prepareSupport: true },
					documentSymbol: { hierarchicalDocumentSymbolSupport: true },
					codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix', 'source'] } }, dataSupport: true, resolveSupport: { properties: ['edit'] } },
					definition: { linkSupport: true },
					synchronization: { didSave: true }
				},
				...capabilities
			}
		});
		this.notify('initialized', {});
		return result;
	}

	async stop() {
		await this.request('shutdown').catch(() => {});
		this.notify('exit');
		const timer = setTimeout(() => this.child.kill('SIGKILL'), 5000);
		const code = await this.closed;
		clearTimeout(timer);
		return code;
	}
}
