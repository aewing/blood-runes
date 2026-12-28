<script lang="ts">
	const fallback = 1;
	let { title, level = fallback, options = { deep: 1 } }: { title: string; level?: number; options?: { deep: number } } = $props();
	function show(size: number) {
		const label = { size, level };
		return label.size + label.level + options.deep;
	}
	const label = title;
</script>

<p title={label}>{show(level)}</p>
