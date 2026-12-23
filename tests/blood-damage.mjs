// Breaks components with Blood at random. The compiler has to give an error with a place inside the file,
// or a result, but never stop on a bug of its own.
// usage: node tests/blood-damage.mjs [--rounds 300] [--seed 1]
// With LAST=FILE, the last input is in FILE, to find out what made it hang.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { compile } from '../npm/src/index.js';
import { damaged, random } from './damage.mjs';

const option = (name, fallback) => (process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : fallback);
const rounds = option('--rounds', 300);
const seed = option('--seed', 1);

const folder = new URL('./blood/src/', import.meta.url);
const files = readdirSync(folder).filter((name) => name.endsWith('.svelte') && readFileSync(new URL(name, folder), 'utf8').includes('lang="blood"'));

const next = random(seed);
const counts = { errors: 0, results: 0, stops: 0 };
for (const file of files) {
	const source = readFileSync(new URL(file, folder), 'utf8');
	for (let i = 0; i < rounds; i++) {
		const broken = damaged(next, source, true);
		if (process.env.LAST) writeFileSync(process.env.LAST, broken);
		const generate = i % 2 ? 'client' : 'server';
		try {
			compile(broken, { filename: file, generate, dev: i % 3 === 0 });
			counts.results++;
		} catch (error) {
			const at = error.position;
			const is_fine = error.name === 'CompileError' && (!at || (at[0] <= at[1] && at[1] <= broken.length));
			if (is_fine) {
				counts.errors++;
				continue;
			}
			counts.stops++;
			if (counts.stops <= 5) console.log(`${file}: ${error.name}: ${error.message} ${at ?? ''}\n${broken.slice(0, 3000)}\n`);
		}
	}
}
console.log(`${files.length} components, seed ${seed}: ${counts.errors} errors, ${counts.results} results, ${counts.stops} stops`);
if (counts.stops) process.exit(1);
