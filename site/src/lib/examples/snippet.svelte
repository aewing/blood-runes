<script>
	const runes = [
		{ name: 'air', level: 1 },
		{ name: 'chaos', level: 35 },
		{ name: 'blood', level: 77 }
	];
	let level = $state(40);
</script>

{#snippet row(rune)}
	<li class={{ locked: rune.level > level }}>
		<b>{rune.name}</b> level {rune.level}
	</li>
{/snippet}

<label>
	Your level
	<input type="number" bind:value={level} min="1" max="99" />
</label>
<ul>
	{#each runes as rune (rune.name)}
		{@render row(rune)}
	{/each}
</ul>

<style>
	ul { padding: 0; list-style: none }
	li { padding: 0.5rem 0; border-bottom: 1px solid #8886 }
	.locked { opacity: 0.6; text-decoration: line-through }
</style>
