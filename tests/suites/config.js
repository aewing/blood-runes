// Svelte's own vitest configuration, with our compiler as `svelte/compiler`. run.mjs copies it into the
// checkout of Svelte, where the imports resolve.
import path from 'node:path';
import config from './vitest.config.js';

const ours = process.env.RUNES_ROOT;
const compiler = {
	find: /^svelte\/compiler$/,
	replacement: 'svelte/compiler',
	customResolver: (_, importer) =>
		importer?.startsWith(ours) ? path.resolve('packages/svelte/src/compiler/index.js') : path.join(ours, 'tests/suites/compiler.js')
};

for (const project of config.test.projects) project.resolve.alias = [compiler, ...project.resolve.alias];
config.server = { fs: { strict: false } };
export default config;
