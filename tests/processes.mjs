// Processes, for the tests of programs that have to clean up after themselves.
import { spawnSync } from 'node:child_process';

export const isWindows = process.platform === 'win32';

/** All of them, with their commands. */
export function list() {
	const command = "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CreationDate.Ticks) $($_.CommandLine)\" }";
	const { stdout } = isWindows
		? spawnSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8', maxBuffer: 1e8 })
		: spawnSync('ps', ['-eo', 'pid,ppid,args'], { encoding: 'utf8' });
	return stdout.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(line)).filter(Boolean).map(([line, id, above, rest]) => ({ line, id: Number(id), above: Number(above), rest }));
}

/** The processes that a process started, and those that these started, with their commands. */
export function descendants(pid) {
	const all = list();
	// Windows gives the number of a process that ended to another one, so a parent has to be older.
	const age = (process) => (isWindows ? BigInt(process.rest.split(' ')[0]) : 0n);
	const found = all.filter(({ id }) => id === pid);
	for (const parent of found) found.push(...all.filter((process) => process.above === parent.id && age(process) >= age(parent) && !found.includes(process)));
	return found.slice(1);
}

/** Those of some processes that still run. */
export function left_of(processes) {
	const all = list();
	return processes.filter(({ id, rest }) => all.some((other) => other.id === id && other.rest === rest)).map(({ line }) => line);
}

/** What Ctrl+C does in a console: everything in it gets to know. Only a program in that console can do it. */
export function press_ctrl_c(child) {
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
