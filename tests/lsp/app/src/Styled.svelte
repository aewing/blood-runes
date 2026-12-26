<script lang="ts">
	let open = $state(false);
</script>

<svelte:head><title>Styled</title></svelte:head>

<main class="page" id="top" tabindex="-1">
	<label for="name" title="Name">Name</label>
	<input id="name" type="text" placeholder="Name" autocomplete="name" style="color: teal" />
	<details bind:open><summary>More</summary></details>
	{#if open}
		<img src="a.png" alt="A" loading="lazy" />
	{:else}
		<p class="note big">{@html '<b>closed</b>'}</p>
	{/if}
</main>

<style>
	:root {
		--accent: #ff3e00;
	}
	.page {
		display: grid;
		gap: 1rem;
		background: linear-gradient(to right, #fff, rgba(0, 0, 0, 0.5) 50%, hsl(210, 40%, 60%));
	}
	#top > .note.big,
	p:not(.note):hover {
		color: var(--accent);
		border: 1px solid RebeccaPurple;
	}
	label:where(.a, #b) + input[type='text']::placeholder {
		color: #ABCDEF80;
		outline-color: hwb(120 20% 30%);
	}
	main :is(p, #x.y) li:nth-child(2n + 1) {
		text-decoration: underline wavy #123;
	}
	/* red #fff */
	@media (min-width: 40rem) {
		.page:has(> .big) {
			content: 'red';
			background-image: url(red.png);
		}
	}
</style>
