// Follows the releases of Svelte 5. .github/workflows/follow.yml runs it every day.
// usage: node tools/follow.mjs new [SEEN]     the stable versions after the one that we port, as JSON. The
//                                             file SEEN can have a line for each that has an issue already
//        node tools/follow.mjs previous       the one before ours, to try all this with
//        node tools/follow.mjs report DIR     moves this checkout to the version in DIR, which
//                                             tools/setup.sh made, builds and compares, and writes out/follow.md
import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(import.meta.url), '../..');
process.chdir(root);
const ours = () => JSON.parse(fs.readFileSync('npm/package.json', 'utf8')).peerDependencies.svelte;
const [command, argument] = process.argv.slice(2);

if (command === 'new' || command === 'previous') {
	const versions = await released();
	const at = versions.indexOf(ours());
	if (at < 0) throw new Error(`npm does not have Svelte ${ours()}`);
	if (command === 'previous') console.log(versions[at - 1]);
	else {
		const seen = argument ? fs.readFileSync(argument, 'utf8').split('\n') : [];
		console.log(JSON.stringify(versions.slice(at + 1).filter((version) => !seen.includes(version))));
	}
} else if (command === 'report' && argument) await report(path.resolve(argument));
else {
	console.error('usage: node tools/follow.mjs new [SEEN] | previous | report DIR');
	process.exitCode = 1;
}

/** All stable versions of Svelte 5, the oldest first. */
async function released() {
	const response = await fetch('https://registry.npmjs.org/svelte', { headers: { accept: 'application/vnd.npm.install-v1+json' } });
	if (!response.ok) throw new Error(`npm answered ${response.status}`);
	const numbers = (version) => version.split('.').map(Number);
	return Object.keys((await response.json()).versions)
		.filter((version) => /^5\.\d+\.\d+$/.test(version))
		.sort((a, b) => numbers(a)[1] - numbers(b)[1] || numbers(a)[2] - numbers(b)[2]);
}

async function report(checkout) {
	const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1e8 }).trim();
	if (git(root, 'status', '--porcelain')) throw new Error('this changes the version everywhere, so commit or stash your changes first');
	const from = ours();
	const svelte = path.join(checkout, 'packages/svelte');
	const manifest = JSON.parse(fs.readFileSync(path.join(svelte, 'package.json'), 'utf8'));
	const to = manifest.version;

	// what changed at Svelte
	const old_tag = `refs/tags/svelte@${from}`;
	git(checkout, 'fetch', '-q', '--depth', '1', 'origin', `${old_tag}:${old_tag}`);
	const files = git(checkout, 'diff', '--numstat', '--no-renames', old_tag, 'HEAD', '--', 'packages/svelte/src/compiler')
		.split('\n')
		.filter(Boolean)
		.map((line) => line.split('\t'));
	const old_dependencies = JSON.parse(git(checkout, 'show', `${old_tag}:packages/svelte/package.json`)).dependencies;
	const dependencies = [...new Set([...Object.keys(old_dependencies), ...Object.keys(manifest.dependencies)])]
		.filter((name) => old_dependencies[name] !== manifest.dependencies[name])
		.map((name) => `\`${name}\` from ${old_dependencies[name] ?? 'nothing'} to ${manifest.dependencies[name] ?? 'nothing'}`);

	// the version is part of the output, so it has to change before anything can be the same
	const shown = { stdio: 'inherit' };
	execFileSync(process.execPath, ['tools/svelte-version.mjs', to], shown);
	execFileSync('tools/build-wasm.sh', shown);

	const tests = path.join(svelte, 'tests');
	const source = path.join(svelte, 'src');
	const seeds = (count, ...args) => Array.from({ length: count }, (_, i) => ['node', ...args, '--seed', `${i + 1}`]);
	const checks = [
		['Components', seeds(5, 'tests/api.mjs', svelte, tests)],
		['Modules', seeds(2, 'tests/api.mjs', svelte, tests, source, '--modules')],
		['Trees of `parse`', seeds(2, 'tests/api.mjs', svelte, tests, '--trees')],
		['Broken components', seeds(3, 'tests/api.mjs', svelte, tests, '--damage')],
		['`preprocess`', seeds(1, 'tests/preprocess.mjs', svelte, tests, '--random', '2000')],
		['`print`', seeds(1, 'tests/print.mjs', svelte, tests, source, 'tests/js-samples.txt', '--rounds', '2')],
		['`migrate`', [['node', 'tests/migrate.mjs', svelte, tests]]],
		['Runtime functions that our code calls', [['node', 'tests/runtime.mjs', svelte]]],
		['Tests of the npm package', [['node', '--test', ...fs.readdirSync('npm/test').filter((name) => name.endsWith('.test.js')).map((name) => `npm/test/${name}`)]]],
		['Types', [['sh', 'tests/types.sh', checkout]]]
	].map(([name, runs]) => ({ name, runs, results: [] }));
	const queue = checks.flatMap((check) => check.runs.map((run) => () => attempt(run).then((result) => check.results.push(result))));
	// most of them have several threads of their own
	await Promise.all([1, 2].map(async () => {
		while (queue.length) await queue.shift()();
	}));

	const examples = new Map();
	const rows = checks.map(({ name, results }) => {
		const failed = results.filter(({ code }) => code !== 0);
		for (const { output } of failed) {
			const parts = output.split(/^(?=--- )/m).filter((part) => part.startsWith('--- '));
			// the counts come last. A check without examples shows its end, which says what went wrong
			const texts = parts.length ? parts.map((part) => part.replace(/\n(?:\{ |\{\n|┌)[^]*$/, '')) : [`--- the end of what it says\n${output.trimEnd().slice(-1500)}`];
			for (const text of texts) {
				const clean = text.replaceAll(`${checkout}/`, '').replaceAll(`${root}/`, '').trim();
				const key = `${name} ${clean.split('\n')[0]}`;
				if (!examples.has(key)) examples.set(key, { name, text: clean.split('\n').slice(-30).map((line) => (line.length > 500 ? `${line.slice(0, 500)}…` : line)).join('\n') });
			}
		}
		const different = failed.reduce((sum, { output }) => sum + [...output.matchAll(/\bdifferent: (\d+)|\bmissing: (\d+)|^# fail (\d+)/gm)].reduce((n, [, ...counts]) => n + +counts.find(Boolean), 0), 0);
		return { name, passed: !failed.length, different, text: !failed.length ? 'the same' : different ? `**${different} differ**` : '**failed**' };
	});

	const same = rows.every(({ passed }) => passed);
	const untouched = !files.length && !dependencies.length;
	const lines = [`<!-- svelte ${to} -->`];
	if (same) lines.push(`**The output is the same** as that of Svelte ${to} in everything that was compared, once our version number changes from ${from}.`);
	else if (rows.some(({ different }) => different)) lines.push(`**The output is not the same** as that of Svelte ${to}, apart from the version number, which is ${from} now.`);
	else lines.push(`**Not known whether the output is the same** as that of Svelte ${to}: a check failed without a comparison. The version is ${from} now.`);
	if (untouched) lines.push('Nothing changed in the compiler of Svelte or in what it depends on.');
	else if (same) lines.push('The compiler did change, so read those changes before relying on this: the tests may not reach them.');
	lines.push('CONTRIBUTING.md says what to do, under "Following a new Svelte release".');
	lines.push(['| Check | Result |', '|---|---|', ...rows.map(({ name, text }) => `| ${name} | ${text} |`)].join('\n'));

	const link = `https://github.com/sveltejs/svelte/compare/svelte@${from}...svelte@${to}`;
	lines.push(`## Changes in Svelte's compiler\n\n[Everything between the two versions](${link})`);
	if (dependencies.length) lines.push(`Dependencies: ${dependencies.join(', ')}`);
	if (files.length) {
		const list = files.map(([added, removed, file]) => `| \`${file.replace('packages/svelte/src/compiler/', '')}\` | +${added} −${removed} |`);
		lines.push([`| ${files.length} files in \`packages/svelte/src/compiler\` | Lines |`, '|---|---|', ...list.slice(0, 200)].join('\n'));
		if (list.length > 200) lines.push(`and ${list.length - 200} more`);
	}
	if (examples.size) lines.push('## Examples');
	let text = lines.join('\n\n');
	// each check gets its turn. GitHub takes 65,536 characters
	const groups = Object.values(Object.groupBy(examples.values(), ({ name }) => name));
	const picked = [0, 1, 2, 3].flatMap((i) => groups.flatMap((group) => group[i] ?? []));
	for (const { name, text: example } of picked.slice(0, 12)) {
		const fence = '`'.repeat(Math.max(3, ...[...example.matchAll(/`+/g)].map(([ticks]) => ticks.length + 1)));
		const block = `\n\n${name}:\n\n${fence}text\n${example}\n${fence}`;
		if (text.length + block.length < 60_000) text += block;
	}
	fs.mkdirSync('out', { recursive: true });
	fs.writeFileSync('out/follow.md', `${text}\n`);
	console.log(`${same ? 'the same' : 'not the same, or not known'}: see out/follow.md`);
}

/** Runs a command to its end, whatever that is. */
function attempt([program, ...args]) {
	console.log([program, ...args].join(' '));
	const options = { encoding: 'utf8', maxBuffer: 1e8, timeout: 600_000, env: { ...process.env, NO_COLOR: '1' } };
	return new Promise((done) => {
		execFile(program === 'node' ? process.execPath : program, args, options, (error, stdout, stderr) => {
			const why = error?.killed ? '\nstopped after 10 minutes' : '';
			done({ code: error ? 1 : 0, output: stdout + (error ? stderr : '') + why });
		});
	});
}
