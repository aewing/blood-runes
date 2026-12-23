// Runs one compiler phase over many files: `OUT/N` gets the result for file N, or `OUT/N.error`.
// When a file crashes the compiler, `OUT/N.crash` gets the report and the run goes on after it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// A worker takes about 250 MB. This leaves 3 GB to everything else.
const WORKERS = Math.max(2, Math.min(6, os.availableParallelism(), Math.floor((os.freemem() / 2 ** 30 - 3) * 4)));
const MAX_CRASHES = 20;

export async function runPhase(phase, files, out) {
	fs.rmSync(out, { recursive: true, force: true });
	fs.mkdirSync(out, { recursive: true });
	// Compiles everything once. Workers that all start with nothing compiled get in each other's way.
	const nothing = path.join(out, 'list-none');
	fs.writeFileSync(nothing, '');
	const report = await run([phase, nothing, out, '0']);
	if (report) throw new Error(report);
	const size = Math.ceil(files.length / WORKERS);
	const jobs = [];
	for (let first = 0; first < files.length; first += size) jobs.push(runPart(phase, files, first, Math.min(first + size, files.length), out));
	await Promise.all(jobs);
}

async function runPart(phase, files, first, end, out) {
	const list = path.join(out, `list-${first}`);
	for (let crashes = 0; first < end; ) {
		fs.writeFileSync(list, files.slice(first, end).join('\n'));
		const report = await run([phase, list, out, `${first}`]);
		if (!report) return;
		// Results are written in order, so the first file without one is the culprit.
		while (first < end && (fs.existsSync(path.join(out, `${first}`)) || fs.existsSync(path.join(out, `${first}.error`)))) first++;
		if (first === end || !/blood trap|signal|timed out/i.test(report) || ++crashes > MAX_CRASHES) throw new Error(report);
		fs.writeFileSync(path.join(out, `${first}.crash`), report);
		first++;
	}
}

// With RUNES_BUILT set this uses the built command, and otherwise the same code in a test.
function run(job) {
	const [command, args] = process.env.RUNES_BUILT
		? [path.join(root, 'out/phases'), job]
		: ['blood', ['test', 'runes.phases', '-k', 'phase over files', '--timeout=100']];
	return new Promise((resolve) => {
		const child = spawn(command, args, { cwd: root, env: { ...process.env, RUNES_JOB: job.join(' ') } });
		let output = '';
		child.stdout.on('data', (data) => (output += data));
		child.stderr.on('data', (data) => (output += data));
		child.on('close', (code) => resolve(code === 0 ? '' : output || `exit code ${code}`));
	});
}
