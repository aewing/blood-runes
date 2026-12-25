import { readFile, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOOD_VERSION, BloodError, Builder, ToolchainError } from './programs.js';
import { units } from './units.js';

const PREFIX = 'blood-runes:';
const SHARED = `\0${PREFIX}shared`;
/**
 * Stands for a module that is not built yet, in a string. It has the length of what Vite writes for the URL of
 * a file, so that source maps stay right. `u` is a URL, and `t` the module as text.
 */
const mark = (/** @type {'u' | 't'} */ kind, /** @type {string} */ name) => `__BLOOD_RUNES__${kind}${name.padEnd(20, '_')}__`;
const marks = /__BLOOD_RUNES__([ut])([0-9a-z]+)_*__/g;
/** Vite has `/` in all paths. */
const slashed = (path) => (process.platform === 'win32' ? path.replaceAll('\\', '/') : path);
const runtime = slashed(fileURLToPath(new URL('./component.js', import.meta.url)));

/**
 * Vite looks for dependencies in the scripts of components before the first page, as if they were
 * JavaScript. In a script with Blood only the imports are, and those come first.
 */
const scan = {
	name: 'blood-runes:scan',
	load: {
		filter: { id: /\.svelte$/ },
		async handler(id) {
			const source = await readFile(id, 'utf8').catch(() => '');
			const scripts = [...source.matchAll(/<script([^>]*)>(.*?)<\/script/gs)];
			if (!scripts.some(([, attributes]) => /\slang=(["']?)blood\1(\s|$)/.test(attributes))) return;
			const imports = scripts.flatMap(([, , text]) => text.match(/^\s*import\s[^'"]*(['"]).*?\1/gm) ?? []);
			return { code: `${imports.join(';\n')};\nexport default {};`, moduleType: 'js' };
		}
	}
};

/**
 * Builds the programs of components with `<script lang="blood">`. It goes next to the Svelte plugin,
 * which has to use the compiler of this package.
 * @param {{ blood?: string, optimize?: 'z' | 's' | '1' | '2' | '3', share?: boolean }} [options]
 * @returns {any}
 */
export function blood(options = {}) {
	units.has_plugin = true;
	/** @type {Builder} */
	let builder;
	let has_warned = false;
	/** Whether the programs are built together at the end, which is for builds and not for development. */
	let is_shared = false;
	/** What each environment of a build got. @type {WeakMap<any, { shared?: Buffer, parts: Map<string, Buffer>, files: Map<string, string> }>} */
	const built = new WeakMap();

	/** Runs a build, and shows its errors at their place. */
	async function attempt(context, unit, job) {
		try {
			if (!has_warned) {
				has_warned = true;
				const { version } = await builder.toolchain();
				if (version !== BLOOD_VERSION) context.warn(`Components with Blood are made for Blood ${BLOOD_VERSION}, and this is ${version}. Blood changes between versions, so this may fail`);
			}
			return await job();
		} catch (error) {
			if (error instanceof ToolchainError) context.error(error.message);
			if (error instanceof BloodError) {
				const id = error.filename ?? unit?.filename;
				context.error({ message: error.message, id, loc: error.loc && { file: id, ...error.loc }, frame: error.frame });
			}
			throw error;
		}
	}

	return {
		name: 'blood-runes',
		enforce: 'pre',

		config: () => ({ optimizeDeps: { exclude: ['blood-runes'], rolldownOptions: { plugins: [scan] } } }),

		async configResolved(config) {
			const folder = join(config.root, 'node_modules/.cache/blood-runes');
			await mkdir(folder, { recursive: true });
			builder = new Builder({ ...options, folder });
			is_shared = config.command === 'build' && options.share !== false;
		},

		resolveId(id) {
			if (id.startsWith(PREFIX)) return `\0${id}`;
			// The small runtime belongs to the app. As a dependency of its own, it would be missing on a server
			// that only installs what the app needs to run.
			if (id === 'blood-runes/component') return runtime;
		},

		async load(id, { ssr } = {}) {
			if (!id.startsWith(`\0${PREFIX}`)) return;
			if (id === SHARED) return `import { decode } from 'blood-runes/component';\nconst text =\n"${mark('t', 'shared')}";\nexport default text ? decode(text) : undefined;\n`;
			const unit = units.list.get(id.slice(PREFIX.length + 1));
			if (!unit) this.error('The Svelte plugin has to use the compiler of blood-runes: `svelte({ compiler })`');
			const name = JSON.stringify(basename(unit.filename ?? 'the component'));
			if (is_shared) {
				if (ssr) return `import { embedded } from 'blood-runes/component';\nimport shared from '${PREFIX}shared';\nexport default embedded(\n"${mark('t', unit.name)}",\n${name}, shared);\n`;
				return `import { load } from 'blood-runes/component';\nexport default await load("${mark('u', unit.name)}", ${name}, "${mark('u', 'shared')}");\n`;
			}
			const path = await attempt(this, unit, () => builder.build(unit));
			if (ssr) {
				const text = (await readFile(path)).toString('base64');
				return `import { embedded } from 'blood-runes/component';\nexport default embedded(${JSON.stringify(text)}, ${name});\n`;
			}
			return `import { load } from 'blood-runes/component';\nimport url from ${JSON.stringify(`${slashed(path)}?url&no-inline`)};\nexport default await load(url, ${name});\n`;
		},

		async buildEnd(error) {
			if (error || !is_shared) return;
			const ids = [...this.getModuleIds()].filter((id) => id.startsWith(`\0${PREFIX}`) && id !== SHARED);
			const found = ids.map((id) => /** @type {import('./programs.js').Unit} */ (units.list.get(id.slice(PREFIX.length + 1))));
			if (found.length > 0) built.set(this.environment, { ...(await attempt(this, undefined, () => builder.build_together(found))), files: new Map() });
		},

		renderStart() {
			const result = built.get(this.environment);
			if (!result || this.environment.config.consumer !== 'client') return;
			for (const [name, source] of result.parts) result.files.set(name, this.emitFile({ type: 'asset', name: `${file_name(name)}.wasm`, source }));
			if (result.shared) result.files.set('shared', this.emitFile({ type: 'asset', name: 'blood-shared.wasm', source: result.shared }));
		},

		renderChunk(code) {
			if (!code.includes('__BLOOD_RUNES__')) return;
			const result = built.get(this.environment);
			return {
				code: code.replace(marks, (_, kind, name) => {
					if (kind === 'u') return result?.files.has(name) ? `__VITE_ASSET__${result.files.get(name)}__` : '';
					return ((name === 'shared' ? result?.shared : result?.parts.get(name)) ?? Buffer.alloc(0)).toString('base64');
				}),
				map: null
			};
		}
	};
}

/** The name of a component for the file of its program. @param {string} name */
const file_name = (name) => basename(units.list.get(name)?.filename ?? 'component', '.svelte');
