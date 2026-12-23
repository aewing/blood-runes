<script lang="blood">
	struct Point { x: f64, y: f64, name: Option<str> }

	let { start, label = "none", points = [], value = $bindable(5), onpick, onmaybe, children, row, title }: {
		start: i64
		label: str
		points: Vec<Point>
		value: i64
		onpick: (i64, Point) -> ()
		onmaybe: Option<(str) -> ()>
		children: Snippet
		row: Option<Snippet<[Point, u64]>>
		title: Option<str>
	} = $props()

	let sum: f64 = $derived({
		let total = 0.0
		for point in points { total += point.x * point.y }
		total
	})
</script>

<section>
	<h3>{title ?? "untitled"}: {label} {start * 2} {value}</h3>
	<p class="sum">{sum}</p>
	<button class="more" onclick={() => value += start}>more</button>
	{#each points as point, i}
		<button class="pick" onclick={() => { onpick(i.to_i64(), point); onmaybe("picked ${point.name ?? "nobody"}") }}>{point.x}</button>
		{@render row(point, i)}
	{/each}
	{#if children}{@render children()}{/if}
</section>
