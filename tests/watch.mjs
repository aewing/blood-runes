// Changes a project under `runes check --watch`. After each change its output has to be the one of a new
// `runes check`, and in the end nothing may stay behind.
// usage: node tests/watch.mjs. Needs out/runes, and `npm ci --prefix tests/check --ignore-scripts`.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixtures = path.join(root, 'tests/check');
const runes = path.join(root, 'out/runes');
const env = { ...process.env, CLAUDECODE: '', FORCE_COLOR: '', NO_COLOR: '', CI: '' };
const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const isWindows = process.platform === 'win32';
const lines = (text) => text.replace(/^\d+ /gm, '').trim().split('\n').sort().join('\n');

/** The steps for each project: what changes, and what the change is there to test. */
const STEPS = {
	app: [
		['an error in a component', (at) => at.write('src/New.svelte', '<script lang="ts">\n\tlet n: string = 1;\n</script>\n\n{n}\n')],
		['its repair', (at) => at.write('src/New.svelte', '<script lang="ts">\n\tlet n: string = "";\n</script>\n\n{n}\n')],
		['a warning of the compiler alone', (at) => at.write('src/New.svelte', '<img src="a.png">\n<style>\n\t.unused { color: red }\n</style>\n')],
		['a syntax error', (at) => at.write('src/New.svelte', '{#if a}\n')],
		['the words that end a round, in code', (at) => at.write('src/New.svelte', '<script lang="ts">\n\tlet n: number =\n[""] || "Watching for file changes."\n</script>\n\n{n}\n')],
		['the component is gone', (at) => at.remove('src/New.svelte')],
		['a module that components import', (at) => at.edit('src/lib/numbers.ts', (text) => `${text}\nexport const wrong: number = '';\n`)],
		['another way to save, with a new file in its place', (at) => at.replace('src/lib/numbers.ts', (text) => text.replace("export const wrong: number = '';\n", ''))],
		['a config of Svelte', (at) => at.write('svelte.config.js', 'export default { compilerOptions: { runes: true } };\n')],
		['the tsconfig', (at) => at.edit('tsconfig.json', (text) => text.replace(/"strict":\s*true/, '"strict": false'))],
		['a tsconfig that is broken', (at) => at.write('tsconfig.json', '{ "compilerOptions": '), 'any'],
		['the tsconfig as it was', (at) => at.restore('tsconfig.json')]
	],
	references: [
		['a module of a referenced project', (at) => at.edit('lib/src/one.ts', (text) => `${text}\nexport const more: number = '';\n`)],
		['a component of the other one', (at) => at.edit('app/src/B.svelte', (text) => `${text}\n<img src="a.png">\n`)]
	]
};

/** The processes that a process started, and those that these started, with their commands. */
function descendants(pid) {
	const command = "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CreationDate.Ticks) $($_.CommandLine)\" }";
	const { stdout } = isWindows
		? spawnSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8', maxBuffer: 1e8 })
		: spawnSync('ps', ['-eo', 'pid,ppid,args'], { encoding: 'utf8' });
	const all = stdout.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(line)).filter(Boolean).map(([line, id, above, rest]) => ({ line, id: Number(id), above: Number(above), rest }));
	// Windows gives the number of a process that ended to another one, so a parent has to be older.
	const age = (process) => (isWindows ? BigInt(process.rest.split(' ')[0]) : 0n);
	const found = all.filter(({ id }) => id === pid);
	for (const parent of found) found.push(...all.filter((process) => process.above === parent.id && age(process) >= age(parent) && !found.includes(process)));
	return { all, below: found.slice(1) };
}

/** What Ctrl+C does in a console: everything in it gets to know. Only a program in that console can do it. */
function press_ctrl_c(child) {
	if (!isWindows) return child.kill('SIGINT');
	const script = `
		$k = Add-Type -PassThru -Name Console -Namespace Win32 -MemberDefinition '
			[DllImport("kernel32.dll")] public static extern bool FreeConsole();
			[DllImport("kernel32.dll")] public static extern bool AttachConsole(uint pid);
			[DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
			[DllImport("kernel32.dll")] public static extern bool GenerateConsoleCtrlEvent(uint kind, uint group);'
		$null = $k::FreeConsole()
		if (!$k::AttachConsole(${child.pid})) { exit 3 }
		$null = $k::SetConsoleCtrlHandler([IntPtr]::Zero, $true)
		if (!$k::GenerateConsoleCtrlEvent(0, 0)) { exit 4 }
		Start-Sleep -Milliseconds 200`;
	const { status } = spawnSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'ignore' });
	if (status) throw new Error(`Ctrl+C could not be sent: ${status}`);
}

let failed = false;
function check(name, is_right, detail = '') {
	console.log(`${is_right ? 'right' : 'WRONG'}: ${name}`);
	if (is_right) return;
	failed = true;
	console.log(detail);
}

async function watch(project, compiler) {
	// In the same folder, because the packages are found from there.
	const folder = path.join(fixtures, `.watch-${project}-${compiler}`);
	const original = path.join(fixtures, project);
	fs.rmSync(folder, { recursive: true, force: true });
	fs.cpSync(original, folder, { recursive: true, filter: (from) => !from.includes(`${path.sep}node_modules`) || !from.startsWith(original) });
	const file = (name) => path.join(folder, name);
	const at = {
		write: (name, text) => fs.writeFileSync(file(name), text),
		edit: (name, change) => fs.writeFileSync(file(name), change(fs.readFileSync(file(name), 'utf8'))),
		replace: (name, change) => {
			fs.writeFileSync(file(`${name}.tmp`), change(fs.readFileSync(file(name), 'utf8')));
			fs.renameSync(file(`${name}.tmp`), file(name));
		},
		remove: (name) => fs.rmSync(file(name)),
		restore: (name) => fs.copyFileSync(path.join(original, name), file(name))
	};
	const options = ['check', '--output', 'machine', '--typescript', compiler];
	const child = spawn(runes, [...options, '--watch'], { cwd: folder, env, windowsHide: true }); // which gives it a console of its own
	let text = '';
	child.stdout.setEncoding('utf8').on('data', (part) => (text += part));
	child.stderr.resume();
	const closed = new Promise((resolve) => child.on('close', (code, signal) => resolve(code ?? signal)));
	const rounds = () => text.split(/(?<=^\d+ (?:COMPLETED|FAILURE) .*\n)/m).filter((round) => /^\d+ (COMPLETED|FAILURE)/m.test(round));

	const steps = [['the first check', () => {}], ...STEPS[project]];
	for (const [name, change, outcome] of steps) {
		const before = name === 'the first check' ? 0 : rounds().length;
		const started = performance.now();
		change(at);
		const fresh = spawnSync(runes, options, { cwd: folder, env, encoding: 'utf8' });
		const expected = lines(fresh.stdout);
		// A change can take two rounds, when a file is seen before the one that it needs.
		let [last, took] = ['', 0];
		while (performance.now() - started < 15000) {
			if (rounds().length > before) {
				last = lines(rounds().at(-1));
				took ||= performance.now() - started;
				if (outcome === 'any' || last === expected) break;
			}
			await sleep(20);
		}
		check(`${project}, ${compiler}: ${name} (${Math.round(took)} ms)`, last !== '' && (outcome === 'any' || last === expected), `expected:\n${expected}\n\nactual:\n${last}`);
	}

	await sleep(1000);
	const count = rounds().length;
	fs.writeFileSync(file('notes.txt'), 'x');
	await sleep(1200);
	check(`${project}, ${compiler}: no check for a file that doesn't matter`, rounds().length === count);

	// Windows has no SIGTERM: Node ends the program at once, and it can't do anything about it.
	const { below } = descendants(child.pid);
	// `tsrs` can't watch on Windows, so there it only runs after a change.
	const count_at_work = isWindows && compiler === 'tsrs' ? 0 : 2;
	check(`${project}, ${compiler}: ${count_at_work} or more processes of TypeScript`, below.length >= count_at_work, below.map(({ line }) => line).join('\n'));
	const [stop, code] = compiler === 'tsrs' ? ['Ctrl+C', 130] : ['SIGTERM', isWindows ? 'SIGTERM' : 143];
	if (stop === 'SIGTERM') child.kill(stop);
	else press_ctrl_c(child);
	const status = await Promise.race([closed, sleep(5000).then(() => 'still running')]);
	check(`${project}, ${compiler}: ends with ${stop}`, status === code, String(status));
	await sleep(200);
	const { all } = descendants(child.pid);
	const left = below.filter(({ id, rest }) => all.some((other) => other.id === id && other.rest === rest));
	check(`${project}, ${compiler}: nothing stays behind`, left.length === 0, left.map(({ line }) => line).join('\n'));
	fs.rmSync(folder, { recursive: true, force: true });
}

await Promise.all(Object.keys(STEPS).flatMap((project) => ['tsrs', 'typescript'].map((compiler) => watch(project, compiler))));
process.exit(failed ? 1 : 0);
