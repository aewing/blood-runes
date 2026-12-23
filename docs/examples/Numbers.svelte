<script lang="blood">
	const BARS: u64 = 40

	struct Summary {
		mean: f64
		deviation: f64
		median: f64
		bars: Vec<f64>
	}

	let size: u64 = $state(200_000)
	let rolls: u64 = $state(3)

	let numbers: Vec<f64> = $derived(roll(size, rolls))
	let summary: Summary = $derived(summarize(numbers))

	/// Each number is the mean of some random ones.
	/// The more there are, the closer the chart is to a bell curve.
	fn roll(size: u64, rolls: u64) -> Vec<f64> {
		let out = Vec.with_capacity<f64>(size)
		let state: u32 = 2463534242
		for _ in 0..size {
			let sum = 0.0
			for _ in 0..rolls {
				state = state ^ (state << 13)
				state = state ^ (state >> 17)
				state = state ^ (state << 5)
				sum += state.to_f64() / 4294967296.0
			}
			out.push(sum / rolls.to_f64())
		}
		out
	}

	fn summarize(numbers: Vec<f64>) -> Summary {
		let count = numbers.len().to_f64()
		let sum = 0.0
		for number in numbers { sum += number }
		let mean = sum / count

		let squares = 0.0
		let bars: Vec<f64> = [0.0 for _ in 0..BARS]
		for number in numbers {
			squares += (number - mean) * (number - mean)
			bars[(number * BARS.to_f64()).to_u64()] += 1.0
		}

		let sorted = numbers.clone()
		std.slice.sort_f64(mut sorted)

		let highest = 0.0
		for bar in bars { if bar > highest { highest = bar } }
		Summary {
			mean,
			deviation: (squares / count).sqrt(),
			median: sorted[sorted.len() / 2],
			bars: [bar / highest * 100.0 for bar in bars],
		}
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
