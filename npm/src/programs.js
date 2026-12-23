// Builds the programs of components with Blood by running `blood build`. Only the Vite plugin uses it.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The version of Blood that the programs are written for. */
export const BLOOD_VERSION = '0.0.19';

const bridge = fileURLToPath(new URL('../blood/bridge', import.meta.url));
const linker = fileURLToPath(new URL('../tools/wasm-ld', import.meta.url));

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
		execFile(command, args, { ...options, maxBuffer: 1 << 26, encoding: 'utf8' }, (error, stdout, stderr) => {
			if (error && typeof error.code === 'string') done({ code: -1, output: error.message });
			else done({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}\n${stderr}` });
		});
	});
}

/** Where a program is on the PATH. */
function find(names, env) {
	for (const name of names) {
		for (const folder of (env.PATH ?? '').split(delimiter)) {
			if (folder && existsSync(join(folder, name))) return join(folder, name);
		}
	}
}

/**
 * Finds Blood and Clang, and says what is missing.
 * @param {{ blood?: string }} options
 */
export async function find_toolchain({ blood: wanted }) {
	const env = process.env;
	const own = join(homedir(), '.blood/bin/blood');
	const blood = wanted ?? find(['blood'], env) ?? (existsSync(own) ? own : undefined);
	const help = 'https://aewing.github.io/blood-runes/docs/blood-components/#what-you-need says how to install it';
	if (!blood) throw new ToolchainError(`Components with \`<script lang="blood">\` need Blood ${BLOOD_VERSION}, and there is no \`blood\` on the PATH or in ~/.blood. ${help}`);
	const version = await run(blood, ['-V']);
	const found = /blood (\S+)/.exec(version.output)?.[1];
	if (!found) throw new ToolchainError(`\`${blood}\` did not run: ${version.output.trim()}`);
	let clang = env.BLOOD_CC;
	if (!clang) {
		const newer = Array.from({ length: 10 }, (_, i) => `clang-${30 - i}`);
		for (const candidate of ['clang', ...newer].map((name) => find([name], env))) {
			if (candidate && (await clang_version(candidate)) >= 21) {
				clang = candidate;
				break;
			}
		}
	}
	const clang_found = clang ? await clang_version(clang) : 0;
	if (!clang || clang_found < 21) {
		throw new ToolchainError(`Components with \`<script lang="blood">\` need Clang 21 or newer${clang ? `, and \`${clang}\` is ${clang_found || 'not one'}` : ', and none is on the PATH'}. BLOOD_CC can name one. ${help}`);
	}
	return { blood, clang, version: found };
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
		this.#optimize = options.optimize ?? 'z';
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

	/** @param {Unit} unit */
	async #build(unit) {
		const { blood, clang, version } = await this.toolchain();
		const key = createHash('sha256');
		for (const part of [version, this.#optimize, readFileSync(linker, 'utf8'), unit.code]) key.update(part).update('\0');
		for (const file of ['package.blood', 'src/out.blood', 'src/take.blood']) key.update(await readFile(join(bridge, file)));
		const path = join(this.#folder, `${key.digest('hex').slice(0, 16)}.wasm`);
		if (existsSync(path)) return path;

		const folder = join(this.#folder, `build-${process.pid}-${unit.name}`);
		await rm(folder, { recursive: true, force: true });
		await mkdir(join(folder, 'component/src'), { recursive: true });
		try {
			await cp(bridge, join(folder, 'bridge'), { recursive: true });
			await writeFile(join(folder, 'workspace.blood'), 'Workspace {\n    members: ["bridge", "component"]\n}\n');
			await writeFile(
				join(folder, 'component/package.blood'),
				'Package {\n    name: "runes_component"\n    entry: "runes_component.root"\n    caps: []\n    ffi: Ffi { symbols: ["component_*"] }\n    deps: [Dep { name: "runes.bridge", source: .Path { path: "../bridge" } }]\n}\n'
			);
			await writeFile(join(folder, 'component/src/component.blood'), unit.code);
			const args = ['--json', 'build', 'runes_component', '--release', '--opt', this.#optimize, '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '-o', 'component.wasm'];
			const env = { ...process.env, BLOOD_CC: clang, BLOOD_WASM_LD: process.env.BLOOD_WASM_LD ?? linker, RUNES_STACK_SIZE: String(1 << 20) };
			const { code, output } = await run(blood, args, { cwd: folder, env });
			if (code !== 0) throw explain(unit, output);
			await rename(join(folder, 'component.wasm'), path);
			return path;
		} finally {
			await rm(folder, { recursive: true, force: true });
		}
	}
}

/**
 * Turns what Blood says about the program into an error about the component.
 * @param {Unit} unit
 * @param {string} output
 */
export function explain(unit, output) {
	/** @type {string[]} */
	let messages = [];
	for (const line of output.split('\n')) {
		if (!line.startsWith('{')) continue;
		try {
			const answer = JSON.parse(line);
			messages = answer.diagnostics ?? (answer.message ? [answer.message] : messages);
		} catch {}
	}
	const file = unit.filename ?? 'the component';
	if (messages.length === 0) return new BloodError(`Blood could not build ${file}: ${output.trim()}`);
	const found = messages.map((message) => place(unit, message));
	// one in the user's code says more than one in generated code
	const first = found.find((item) => item.loc) ?? found[0];
	const others = found.filter((item) => item !== first && item.loc && item.loc.line !== first.loc?.line);
	let text = first.text;
	if (others.length > 0) text += `\n\nAnd also:\n${others.map((item) => `${item.loc?.line}:${item.loc?.column} ${item.text}`).join('\n')}`;
	const error = new BloodError(text);
	error.loc = first.loc;
	error.frame = first.frame;
	return error;
}

/**
 * @param {Unit} unit
 * @param {string} message
 */
function place(unit, message) {
	const [first, ...rest] = message.split('\n');
	const parts = /^(?:\[\w+\] )?(?:rejected )?(.*?)(?: \([\w.:# ]+\))*(?: at (\S+?):(\d+):(\d+)(?: \(expr \d+\))?)?$/s.exec(first);
	const hints = rest.filter((line) => line.startsWith('  hint: ')).map((line) => line.trim());
	let text = [parts?.[1] ?? first, ...hints].join('\n').replace(/runes_s\./g, '').replace(/`runes_s`/g, 'the state').replace(/ \((?:component|bridge)\/src\/[^)]*\)/g, '');
	if (/runes\.bridge\.Put/.test(text)) {
		text = text.replace(/\n.*/s, '').replace(/.*for `(.*?)`.*/, 'a value of the type `$1` can\'t go to JavaScript. Numbers, `bool`, `str`, `Option`, `Vec`, tuples, and structs and enums made of them can');
	} else if (/runes\.bridge\.Take/.test(text)) {
		text = text.replace(/\n.*/s, '').replace(/.*for `(.*?)`.*/, 'a value of the type `$1` can\'t come from JavaScript. Numbers, `bool`, `str`, `Option`, `Vec`, tuples, and structs and enums made of them can');
	}
	if (!parts?.[2]?.includes('component.blood')) return { text };
	const at = offset_of(unit.code, Number(parts[3]), Number(parts[4]));
	const mark = mark_at(unit.marks, at);
	if (!mark) return { text };
	const source = Buffer.from(unit.source);
	const before = source.subarray(0, mark).toString().split('\n');
	const loc = { line: before.length, column: before[before.length - 1].length };
	return { text, loc, frame: frame_of(unit.source, loc) };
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
