<script>
	let runes = $state(['blood', 'chaos']);
	let name = $state('');
	let total = $derived(runes.length);

	function carve(event) {
		event.preventDefault();
		if (name) runes.push(name);
		name = '';
	}
</script>

<form onsubmit={carve}>
	<input bind:value={name} aria-label="Rune" placeholder="nature" />
	<button>Carve</button>
</form>

<ul>
	{#each runes as rune}
		<li>{rune}</li>
	{/each}
</ul>
<p>{total} {total === 1 ? 'rune' : 'runes'}</p>

<style>
	li { color: crimson }
</style>
