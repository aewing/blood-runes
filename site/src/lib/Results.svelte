<script>
	/** @type {{ benchmark: typeof import('../../../bench/results.json') }} */
	let { benchmark } = $props();
	const { about, results, build } = $derived(benchmark);
	const all = $derived({ ...results, whole: build.whole, compiling: build.compiling });

	const rows = {
		whole: ['Whole Vite build', 'ms'],
		compiling: ['The part of it spent compiling', 'ms'],
		client: ['Compile for the browser, once', 'ms'],
		server: ['Compile for the server, once', 'ms'],
		warm: ['Compile for the browser, 12th time', 'ms'],
		start: ['Load the compiler', 'ms'],
		one_thread: ['Native command, 1 thread', 'ms'],
		folder: ['Native command, all threads', 'ms'],
		memory: ['Most memory in use', 'MB']
	};
	const number = (/** @type {number} */ value) => Math.round(value).toLocaleString('en');
</script>

<h2 id="results">Results</h2>
<p>
	{about.date}, on {about.machine}, with Node {about.node.slice(1)} and Svelte {about.svelte}. {number(about.files)} components with {number(about.lines)} lines. Each number is the middle one of {about.rounds} runs{about.warm_rounds ? ` (${about.warm_rounds} for the 12th time, ${build.rounds} for the build)` : ''}, with the lowest and highest below it.
</p>
<div class="table">
	<table>
		<thead><tr><th></th><th>Svelte</th><th>Blood Runes</th><th>Ratio</th></tr></thead>
		<tbody>
			{#each Object.entries(rows) as [key, [label, unit]] (key)}
				{@const { svelte, runes } = all[key]}
				<tr>
					<td>{label}</td>
					{#each [svelte, runes] as { median, low, high }, i (i)}
						<td class="number">{number(median)} {unit}<small>{number(low)} to {number(high)}</small></td>
					{/each}
					<td class="number">{(svelte.median / runes.median).toFixed(1)}×</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.number {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	small {
		display: block;
		color: var(--ink-soft);
	}
</style>
