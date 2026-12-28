<script lang="ts">
	let { title, level = 2 }: { title: string; level?: number } = $props();
</script>

<h1 {title}>{title} {level}</h1>
