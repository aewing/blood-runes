<script>
	/** Takes a second, and fails now and then. */
	async function roll() {
		await new Promise((done) => setTimeout(done, 1000));
		const number = Math.ceil(Math.random() * 6);
		if (number === 1) throw new Error('The die fell off the table');
		return number;
	}

	let result = $state(roll());
</script>

<button onclick={() => (result = roll())}>Roll the die</button>

{#await result}
	<p>Rolling…</p>
{:then number}
	<p>You rolled a <b>{number}</b>.</p>
{:catch error}
	<p>{error.message}.</p>
{/await}
