<script lang="blood">
	let { title, level = 1 }: { title: str, level: i64 } = $props()
</script>

<h1 {title}>{title} {level}</h1>
