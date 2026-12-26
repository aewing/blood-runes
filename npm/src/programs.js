// Builds the programs of components with Blood by running `blood build`. Only the Vite plugin uses it.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { split } from './split.js';

/** The version of Blood that the programs are written for. */
export const BLOOD_VERSION = '0.0.23';

const bridge = fileURLToPath(new URL('../blood/bridge', import.meta.url));
const linker = fileURLToPath(new URL('../tools/wasm-ld', import.meta.url));
const is_windows = process.platform === 'win32';

/** Something that a user can fix. */
export class ToolchainError extends Error {
	name = 'ToolchainError';
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').ExecFileOptions} [options]
 * @returns {Promise<{ code: number, output: string }>}
 */
function run(command, args, options) {
	return new Promise((done) => {
		execFile(command, args, { ...options, maxBuffer: 1 << 26, encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => {
			if (error && typeof error.code === 'string') done({ code: -1, output: error.message });
			else done({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}\n${stderr}` });
		});
	});
}

/** Where a program is, in the folders of the PATH and then in others. */
function find(name, others) {
	const folders = [...(process.env.PATH ?? '').split(delimiter), ...others].filter(Boolean);
	return folders.map((folder) => join(folder, is_windows ? `${name}.exe` : name)).filter((path) => existsSync(path));
}

/** Where the installer of LLVM for Windows puts it. It leaves the PATH alone unless asked. */
const llvm_folders = () => (is_windows ? [join(process.env.ProgramFiles ?? 'C:\\Program Files', 'LLVM/bin')] : []);

/** Where Blood is without a PATH. Its installer for Windows has a place of its own. */
function blood_folders() {
	const local = process.env.LOCALAPPDATA;
	return [join(homedir(), '.blood/bin'), ...(is_windows && local ? [join(local, 'Programs/Blood/bin')] : [])];
}

/**
 * Finds Blood and Clang, and says what is missing.
 * @param {{ blood?: string }} options
 */
export async function find_toolchain({ blood: wanted }) {
	const blood = wanted ?? find('blood', blood_folders())[0];
	const help = 'https://runes.vibes.dev/docs/blood-components/#what-you-need says how to install it';
	if (!blood) throw new ToolchainError(`Components with \`<script lang="blood">\` need Blood ${BLOOD_VERSION}, and there is no \`blood\` on the PATH or in ~/.blood. ${help}`);
	const version = await run(blood, ['-V']);
	const found = /blood (\S+)/.exec(version.output)?.[1];
	if (!found) throw new ToolchainError(`\`${blood}\` did not run: ${version.output.trim()}`);
	let clang = process.env.BLOOD_CC;
	if (!clang) {
		const newer = Array.from({ length: 10 }, (_, i) => `clang-${30 - i}`);
		for (const candidate of ['clang', ...newer].flatMap((name) => find(name, llvm_folders()))) {
			if ((await clang_version(candidate)) >= 21) {
				clang = candidate;
				break;
			}
		}
	}
	const clang_found = clang ? await clang_version(clang) : 0;
	if (!clang || clang_found < 21) {
		throw new ToolchainError(`Components with \`<script lang="blood">\` need Clang 21 or newer${clang ? `, and \`${clang}\` is ${clang_found || 'not one'}` : ', and none is on the PATH'}. BLOOD_CC can name one. ${help}`);
	}
	return { blood, clang, version: found, ...(await find_linker(clang, clang_found, help)) };
}

/**
 * The linker, and what tells it from others. `tools/wasm-ld` looks for one itself, but Windows can't start a script.
 * Blood asks for a stack of 1 MB, which is what the script wants for components.
 */
async function find_linker(clang, wanted, help) {
	const chosen = process.env.BLOOD_WASM_LD;
	if (chosen) return { linker: chosen, linked_by: chosen };
	if (!is_windows) return { linker, linked_by: readFileSync(linker, 'utf8') };
	const toolchains = join(process.env.RUSTUP_HOME ?? join(homedir(), '.rustup'), 'toolchains');
	const rust = existsSync(toolchains) ? readdirSync(toolchains).map((name) => join(toolchains, name, 'lib/rustlib/x86_64-pc-windows-msvc/bin/gcc-ld/wasm-ld.exe')) : [];
	for (const path of [join(dirname(clang), 'wasm-ld.exe'), ...find('wasm-ld', llvm_folders()), ...rust]) {
		if (!existsSync(path)) continue;
		const version = /LLD (\d+)\S*/.exec((await run(path, ['--version'])).output);
		if (Number(version?.[1] ?? 0) >= wanted) return { linker: path, linked_by: version?.[0] ?? '' };
	}
	throw new ToolchainError(`Components with \`<script lang="blood">\` need a \`wasm-ld\` for LLVM ${wanted} or newer, and there is none next to \`${clang}\` or on the PATH. BLOOD_WASM_LD can name one. ${help}`);
}

/** @param {string} path */
async function clang_version(path) {
	return Number(/clang version (\d+)/.exec((await run(path, ['--version'])).output)?.[1] ?? 0);
}

/**
 * @typedef {{ name: string, code: string, marks: number[], source: string, filename?: string }} Unit
 */

/** An error in the Blood code of a component. */
export class BloodError extends Error {
	name = 'BloodError';
	/** @type {{ line: number, column: number } | undefined} */
	loc;
	/** @type {string | undefined} */
	frame;
	/** @type {string | undefined} */
	filename;
}

export class Builder {
	#folder;
	#optimize;
	#options;
	/** @type {ReturnType<typeof find_toolchain> | undefined} */
	#toolchain;
	/** @type {Map<string, Promise<string>>} */
	#built = new Map();
	/** Builds take a lot of memory, so there is one at a time. @type {Promise<any>} */
	#queue = Promise.resolve();

	/** @param {{ folder: string, blood?: string, optimize?: string }} options */
	constructor(options) {
		this.#options = options;
		this.#folder = options.folder;
		this.#optimize = options.optimize ?? 's';
	}

	/** The toolchain, which is only looked for when a component needs it. */
	toolchain() {
		return (this.#toolchain ??= find_toolchain(this.#options));
	}

	/**
	 * Gives the path of the module. The same program is only built once.
	 * @param {Unit} unit
	 */
	build(unit) {
		const known = this.#built.get(unit.name);
		if (known) return known;
		const next = this.#queue.then(() => this.#build(unit));
		this.#queue = next.catch(() => {});
		this.#built.set(unit.name, next);
		// what was missing can be there the next time
		next.catch(() => {
			this.#built.delete(unit.name);
			this.#toolchain = undefined;
		});
		return next;
	}

	/**
	 * Builds the programs of an app together. What they have in common is in `shared`, and `parts` has what each adds
	 * to it, by the name of the unit. A single program has nothing to share.
	 * @param {Unit[]} units
	 * @returns {Promise<{ shared?: Buffer, parts: Map<string, Buffer> }>}
	 */
	async build_together(units) {
		if (units.length === 1) return { parts: new Map([[units[0].name, await readFile(await this.build(units[0]))]]) };
		const sorted = [...units].sort((a, b) => (a.name < b.name ? -1 : 1));
		const next = this.#queue.then(() => this.#compile(sorted));
		this.#queue = next.catch(() => {});
		const whole = await readFile(await next);
		let result;
		try {
			result = split(whole, sorted.map((unit) => `component_${unit.name}`));
		} catch (error) {
			throw new Error(`The WebAssembly of the components could not be split: ${/** @type {Error} */ (error).message}. \`blood({ share: false })\` builds each on its own`, { cause: error });
		}
		return { shared: result.shared, parts: new Map(sorted.map((unit) => [unit.name, /** @type {Buffer} */ (result.parts.get(`component_${unit.name}`))])) };
	}

	/** @param {Unit} unit */
	#build(unit) {
		return this.#compile([unit]);
	}

	/**
	 * Gives the path of a module with these programs. The exports of several have the names of their units in them.
	 * @param {Unit[]} units
	 */
	async #compile(units) {
		const { blood, clang, version, linker, linked_by } = await this.toolchain();
		const key = createHash('sha256');
		for (const part of [version, this.#optimize, linked_by, ...units.map((unit) => unit.code)]) key.update(part).update('\0');
		for (const file of ['package.blood', 'src/out.blood', 'src/take.blood']) key.update(await readFile(join(bridge, file)));
		const name = key.digest('hex').slice(0, 16);
		const path = join(this.#folder, `${name}.wasm`);
		if (existsSync(path)) return path;

		const folder = join(this.#folder, `build-${process.pid}-${name}`);
		await rm(folder, { recursive: true, force: true });
		await mkdir(join(folder, 'component/src'), { recursive: true });
		try {
			await cp(bridge, join(folder, 'bridge'), { recursive: true });
			await writeFile(join(folder, 'workspace.blood'), 'Workspace {\n    members: ["bridge", "component"]\n}\n');
			await writeFile(
				join(folder, 'component/package.blood'),
				`Package {\n    name: "runes_component"\n    entry: "runes_component${units.length > 1 ? '.main' : ''}.root"\n    caps: []\n    ffi: Ffi { symbols: ["component_*"] }\n    deps: [Dep { name: "runes.bridge", source: .Path { path: "../bridge" } }]\n}\n`
			);
			if (units.length > 1) await writeFile(join(folder, 'component/src/main.blood'), 'namespace runes_component.main\n\npub fn root() -> u64 { 0 }\n');
			for (const unit of units) await writeFile(join(folder, `component/src/${file_of(unit)}`), units.length > 1 ? apart(unit) : unit.code);
			const args = ['--json', 'build', 'runes_component', '--release', '--opt', this.#optimize, '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', 'component.wasm'];
			const env = { ...process.env, BLOOD_CC: clang, BLOOD_WASM_LD: linker, RUNES_STACK_SIZE: String(1 << 20) };
			const { code, output } = await run(blood, args, { cwd: folder, env });
			if (code !== 0) throw explain(units, output);
			await rename(join(folder, 'component.wasm'), path);
			return path;
		} finally {
			// On Windows a virus scanner can still have a file open.
			await rm(folder, { recursive: true, force: true, maxRetries: 5 });
		}
	}
}

/** @param {Unit} unit */
const file_of = (unit) => `component_${unit.name}.blood`;

/**
 * The program with a namespace and exports of its own. Every line keeps its place.
 * @param {Unit} unit
 */
const apart = (unit) =>
	unit.code
		.replace(/^namespace runes_component$/m, `namespace runes_component.c${unit.name}`)
		.replace(/^@export\("component_(\w+)"\)(?=\npub fn runes_export_)/gm, `@export("component_${unit.name}_$1")`);

/**
 * Turns what Blood says about the program into an error about the component.
 * @param {Unit[]} units
 * @param {string} output
 */
export function explain(units, output) {
	/** @type {string[]} */
	let messages = [];
	for (const line of output.split('\n')) {
		if (!line.startsWith('{')) continue;
		try {
			const answer = JSON.parse(line);
			messages = answer.diagnostics ?? (answer.message ? [answer.message] : messages);
		} catch {}
	}
	const file = units.length > 1 ? 'the components' : (units[0].filename ?? 'the component');
	if (messages.length === 0) return new BloodError(`Blood could not build ${file}: ${output.trim()}`);
	const found = messages.map((message) => place(units, message));
	// one in the user's code says more than one in generated code
	const first = found.find((item) => item.loc) ?? found[0];
	const others = found.filter((item) => item !== first && item.loc && (item.unit !== first.unit || item.loc.line !== first.loc?.line));
	let text = first.text;
	if (others.length > 0) text += `\n\nAnd also:\n${others.map((item) => `${item.unit === first.unit ? '' : `${item.unit?.filename}:`}${item.loc?.line}:${item.loc?.column} ${item.text}`).join('\n')}`;
	const error = new BloodError(text);
	error.loc = first.loc;
	error.frame = first.frame;
	error.filename = first.unit?.filename;
	return error;
}

/**
 * @param {Unit[]} units
 * @param {string} message
 * @returns {{ text: string, unit?: Unit, loc?: { line: number, column: number }, frame?: string }}
 */
function place(units, message) {
	const [first, ...rest] = message.split('\n');
	const parts = /^(?:\[\w+\] )?(?:rejected )?(.*?)(?: \([\w.:# ]+\))*(?: at (\S+?):(\d+):(\d+)(?: \(expr \d+\))?)?$/s.exec(first);
	const hints = rest.filter((line) => line.startsWith('  hint: ')).map((line) => line.trim());
	let text = [parts?.[1] ?? first, ...hints].join('\n').replace(/runes_s\./g, '').replace(/`runes_s`/g, 'the state').replace(/\brunes_component\.(c[0-9a-f]{16}\.)?/g, '').replace(/ \((?:component|bridge)\/src\/[^)]*\)/g, '');
	if (/runes\.bridge\.Put/.test(text)) {
		text = text.replace(/\n.*/s, '').replace(/.*for `(.*?)`.*/, 'a value of the type `$1` can\'t go to JavaScript. Numbers, `bool`, `str`, `Option`, `Vec`, tuples, and structs and enums made of them can');
	} else if (/runes\.bridge\.Take/.test(text)) {
		text = text.replace(/\n.*/s, '').replace(/.*for `(.*?)`.*/, 'a value of the type `$1` can\'t come from JavaScript. Numbers, `bool`, `str`, `Option`, `Vec`, tuples, and structs and enums made of them can');
	}
	const unit = units.find((unit) => parts?.[2]?.includes(file_of(unit)));
	if (!parts || !unit) return { text };
	const at = offset_of(unit.code, Number(parts[3]), Number(parts[4]));
	const mark = mark_at(unit.marks, at);
	if (!mark) return { text };
	const source = Buffer.from(unit.source);
	const before = source.subarray(0, mark).toString().split('\n');
	const loc = { line: before.length, column: before[before.length - 1].length };
	return { text, unit, loc, frame: frame_of(unit.source, loc) };
}

/** The byte offset of a line and a column, which both count from 1. */
function offset_of(code, line, column) {
	const bytes = Buffer.from(code);
	let at = 0;
	for (let i = 1; i < line; i++) at = bytes.indexOf(10, at) + 1;
	return at + column - 1;
}

/** Where in the component a byte of the program is from. */
function mark_at(marks, at) {
	let found;
	for (let i = 0; i < marks.length && marks[i] <= at; i += 3) found = i;
	if (found === undefined) return undefined;
	const [start, source, length] = marks.slice(found, found + 3);
	return source + Math.min(at - start, length);
}

/** The lines around a place, in the form that Vite shows in its overlay. */
function frame_of(source, { line, column }) {
	const lines = source.split('\n');
	const first = Math.max(0, line - 3);
	const width = String(Math.min(lines.length, line + 2)).length;
	return lines
		.slice(first, line + 2)
		.flatMap((text, i) => {
			const number = first + i + 1;
			const shown = `${String(number).padStart(width)} |  ${text.replace(/\t/g, '  ')}`;
			if (number !== line) return [shown];
			return [shown, `${' '.repeat(width)} |  ${' '.repeat(text.slice(0, column).replace(/\t/g, '  ').length)}^`];
		})
		.join('\n');
}
