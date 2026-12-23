<script>
	const BARS = 40;

	let size = $state(200_000);
	let rolls = $state(3);

	let numbers = $derived(roll(size, rolls));
	let summary = $derived(summarize(numbers));

	function roll(size, rolls) {
		const out = new Float64Array(size);
		let state = 2463534242;
		for (let i = 0; i < size; i++) {
			let sum = 0;
			for (let j = 0; j < rolls; j++) {
				state ^= state << 13;
				state ^= state >>> 17;
				state ^= state << 5;
				sum += (state >>> 0) / 4294967296;
			}
			out[i] = sum / rolls;
		}
		return out;
	}

	function summarize(numbers) {
		let sum = 0;
		for (const number of numbers) sum += number;
		const mean = sum / numbers.length;

		let squares = 0;
		const bars = new Array(BARS).fill(0);
		for (const number of numbers) {
			squares += (number - mean) * (number - mean);
			bars[Math.floor(number * BARS)] += 1;
		}

		const sorted = numbers.slice().sort();
		const highest = Math.max(...bars);
		return {
			mean,
			deviation: Math.sqrt(squares / numbers.length),
			median: sorted[Math.floor(sorted.length / 2)],
			bars: bars.map((bar) => (bar / highest) * 100)
		};
	}
</script>

<label>{size} numbers <input type="range" min="1000" max="1000000" step="1000" bind:value={size} /></label>
<label>{rolls} random ones in each <input type="range" min="1" max="12" bind:value={rolls} /></label>

<div class="bars" aria-hidden="true">
	{#each summary.bars as height}<i style:height="{height}%"></i>{/each}
</div>

<dl>
	<dt>Mean</dt><dd>{summary.mean}</dd>
	<dt>Standard deviation</dt><dd>{summary.deviation}</dd>
	<dt>Median</dt><dd>{summary.median}</dd>
</dl>

<style>
	label {
		display: grid;
		margin-bottom: 0.5rem;
	}

	.bars {
		display: flex;
		align-items: end;
		gap: 1px;
		height: 8rem;
	}

	i {
		flex: 1;
		background: currentColor;
	}

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0 1rem;
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
