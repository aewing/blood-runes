<script lang="blood">
	struct Point { x: i64, label: Option<str> }
	let { points, size = 10, value = $bindable(0), onpick, row }: {
		points: Vec<Point>
		size: i64
		value: i64
		onpick: (Point, bool) -> ()
		row: Option<Snippet<[Point, i64]>>
	} = $props()
</script>
<button onclick={() => value += size}>{value} {points.len()}</button>
