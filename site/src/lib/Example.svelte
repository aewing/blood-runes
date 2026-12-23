<script>
	let runes = $state(['blood', 'chaos', 'law']);
	let name = $state('');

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
	{#each runes as rune, i}
		<li><button onclick={() => runes.splice(i, 1)}>{rune}</button></li>
	{/each}
</ul>
<p>{runes.length} {runes.length === 1 ? 'rune' : 'runes'}. Click one to break it.</p>

<style>
	ul { display: flex; flex-wrap: wrap; gap: 0.75rem; padding: 0; list-style: none }
	li button {
		width: 5rem;
		height: 5rem;
		border: 0;
		border-radius: 50%;
		color: white;
		background: radial-gradient(circle at 35% 25%, #d8472b, #a81a04 60%);
	}
</style>
