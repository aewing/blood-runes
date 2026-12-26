// Processes, for the tests of programs that have to clean up after themselves. Nothing here blocks: PowerShell can
// take more than 10 seconds on a busy machine, and other tests in the same process have to go on listening.
import { spawn } from 'node:child_process';

/** Runs a program to its end. */
function run(command, args) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
		let stdout = '';
		child.stdout.setEncoding('utf8').on('data', (part) => (stdout += part));
		child.on('error', reject).on('close', (status) => resolve({ status, stdout }));
	});
}

export const isWindows = process.platform === 'win32';

/** All of them, with their commands. */
export async function list() {
	const command = "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CreationDate.Ticks) $($_.CommandLine)\" }";
	const { stdout } = await (isWindows ? run('powershell', ['-NoProfile', '-Command', command]) : run('ps', ['-eo', 'pid,ppid,args']));
	return stdout.split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*?)\s*$/.exec(line)).filter(Boolean).map(([line, id, above, rest]) => ({ line, id: Number(id), above: Number(above), rest }));
}

/** The processes that a process started, and those that these started, with their commands. */
export async function descendants(pid) {
	const all = await list();
	// Windows gives the number of a process that ended to another one, so a parent has to be older.
	const age = (process) => (isWindows ? BigInt(process.rest.split(' ')[0]) : 0n);
	const found = all.filter(({ id }) => id === pid);
	for (const parent of found) found.push(...all.filter((process) => process.above === parent.id && age(process) >= age(parent) && !found.includes(process)));
	return found.slice(1);
}

/** Those of some processes that still run. */
export async function left_of(processes) {
	const all = await list();
	return processes.filter(({ id, rest }) => all.some((other) => other.id === id && other.rest === rest)).map(({ line }) => line);
}

/** What Ctrl+C does in a console: everything in it gets to know. Only a program in that console can do it. */
export async function press_ctrl_c(child) {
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
	const { status } = await run('powershell', ['-NoProfile', '-Command', script]);
	if (status) throw new Error(`Ctrl+C could not be sent: ${status}`);
}
