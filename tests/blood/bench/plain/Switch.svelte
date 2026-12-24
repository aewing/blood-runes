<script>
	let { label } = $props();
	let on = $state(false);
</script>

<button aria-pressed={on} onclick={() => (on = !on)}>{label}: {on ? 'on' : 'off'}</button>
