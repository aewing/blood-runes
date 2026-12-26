// Which programs a program started, for tests that nothing stays behind.
import { spawnSync } from 'node:child_process';

const isWindows = process.platform === 'win32';

/** The processes that a process started, and those that these started, with their commands. */
export function descendants(pid) {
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
