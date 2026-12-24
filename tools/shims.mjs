// Puts the type definitions of svelte2tsx into pkg/check/src/shims.blood.
// usage: node tools/shims.mjs PACKAGES   (a folder whose node_modules has svelte2tsx, such as tests/check)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = path.join(path.resolve(process.argv[2]), 'node_modules/svelte2tsx');
const file = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'pkg/check/src/shims.blood');
const raw = (name) => {
	const text = fs.readFileSync(path.join(folder, name), 'utf8');
	let hashes = '#';
	while (text.includes(`"${hashes}`)) hashes += '#';
	return `r${hashes}"${text}"${hashes}`;
};
fs.writeFileSync(file, `namespace runes.check

// Type definitions of Svelte's \`svelte2tsx\` (MIT, see THIRD_PARTY_NOTICES.md), which \`runes.tsx\` makes its
// output for. \`tools/shims.mjs\` puts them here.

priv const SHIMS: str = ${raw('svelte-shims-v4.d.ts')}

priv const NATIVE: str = ${raw('svelte-native-jsx.d.ts')}
`);
