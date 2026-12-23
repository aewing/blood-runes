import { readFile, mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOOD_VERSION, BloodError, Builder, ToolchainError } from './programs.js';
import { units } from './units.js';

const PREFIX = 'blood-runes:';
const runtime = fileURLToPath(new URL('./component.js', import.meta.url));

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
 * @param {{ blood?: string, optimize?: 'z' | 's' | '1' | '2' | '3' }} [options]
 * @returns {any}
 */
export function blood(options = {}) {
	units.has_plugin = true;
	/** @type {Builder} */
	let builder;
	let has_warned = false;

	return {
		name: 'blood-runes',
		enforce: 'pre',

		config: () => ({ optimizeDeps: { exclude: ['blood-runes'], rolldownOptions: { plugins: [scan] } } }),

		async configResolved(config) {
			const folder = join(config.root, 'node_modules/.cache/blood-runes');
			await mkdir(folder, { recursive: true });
			builder = new Builder({ ...options, folder });
		},

		resolveId(id) {
			if (id.startsWith(PREFIX)) return `\0${id}`;
			// The small runtime belongs to the app. As a dependency of its own, it would be missing on a server
			// that only installs what the app needs to run.
			if (id === 'blood-runes/component') return runtime;
		},

		async load(id, { ssr } = {}) {
			if (!id.startsWith(`\0${PREFIX}`)) return;
			const unit = units.list.get(id.slice(PREFIX.length + 1));
			if (!unit) this.error('The Svelte plugin has to use the compiler of blood-runes: `svelte({ compiler })`');
			let path;
			try {
				if (!has_warned) {
					has_warned = true;
					const { version } = await builder.toolchain();
					if (version !== BLOOD_VERSION) this.warn(`Components with Blood are made for Blood ${BLOOD_VERSION}, and this is ${version}. Blood changes between versions, so this may fail`);
				}
				path = await builder.build(unit);
			} catch (error) {
				if (error instanceof ToolchainError) this.error(error.message);
				if (error instanceof BloodError) this.error({ message: error.message, id: unit.filename, loc: error.loc && { file: unit.filename, ...error.loc }, frame: error.frame });
				throw error;
			}
			const name = JSON.stringify(basename(unit.filename ?? 'the component'));
			if (ssr) {
				const text = (await readFile(path)).toString('base64');
				return `import { embedded } from 'blood-runes/component';\nexport default embedded(${JSON.stringify(text)}, ${name});\n`;
			}
			return `import { load } from 'blood-runes/component';\nimport url from ${JSON.stringify(`${path}?url&no-inline`)};\nexport default await load(url, ${name});\n`;
		}
	};
}
