<script>
	/** @type {{ benchmark: typeof import('../../../bench/results.json') }} */
	let { benchmark } = $props();
	const { about, results, build } = $derived(benchmark);
	const names = {
		whole: ['The whole Vite build', 'ms'],
		compiling: ['Its compiling part', 'ms'],
		client: ['Compile for the browser', 'ms'],
		server: ['Compile for the server', 'ms'],
		warm: ['Compile for the browser, 12th time', 'ms'],
		start: ['Start the compiler', 'ms'],
		one_thread: ['Native command, 1 thread', 'ms'],
		folder: ['Native command, all threads', 'ms'],
		memory: ['Peak memory', 'MB']
	};
	const rows = $derived(Object.entries(names).map(([key, [label, unit]]) => ({ label, unit, ...{ ...results, whole: build.whole, compiling: build.compiling }[key] })));
	const number = (/** @type {number} */ value) => Math.round(value).toLocaleString('en');
</script>

<p>
	Each time is the median, with the fastest and slowest run below it.
</p>
<div class="table" role="region" aria-label="Results" tabindex="0">
	<table>
		<thead><tr><th>What we timed</th><th>Svelte</th><th>Blood Runes</th><th>Improvement</th></tr></thead>
		<tbody>
			{#each rows as { label, unit, svelte, runes } (label)}
				<tr>
					<td>{label}</td>
					{#each [svelte, runes] as { median, low, high }, i (i)}
						<td class="number">{number(median)} {unit}<small>{number(low)} to {number(high)}</small></td>
					{/each}
					<td class="number times">{(svelte.median / runes.median).toFixed(1)}×</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<p>
	Measured on {new Date(about.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} with Node {about.node.slice(1)} and Svelte {about.svelte}, on an {about.machine.replace(/\(R\)|Processor /g, '')}. The compiler alone gets {number(about.files)} components with {number(about.lines)} lines. There were {about.rounds} runs, or {build.rounds} for the whole build{about.warm_rounds ? ` and ${about.warm_rounds} for the 12th time` : ''}.
</p>

<style>
	.number {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.times {
		color: var(--blood);
		font: 600 1.5rem / 1.2 var(--display);
		font-variant-numeric: lining-nums;
	}

	small {
		display: block;
		color: var(--ink-soft);
	}
</style>
