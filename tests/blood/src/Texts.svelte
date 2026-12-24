<script lang="blood">
	struct Named { name: str, size: i64 }

	let { texts, named }: { texts: Vec<str>, named: Vec<Named> } = $props()
</script>

{#each texts as text}<pre>{text.len()} {text}</pre>{/each}
{#each named as item}<b>{item.name} {item.size}</b>{/each}
