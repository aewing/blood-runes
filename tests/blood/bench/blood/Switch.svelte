<script lang="blood">
	let { label }: { label: str } = $props()
	let on: bool = $state(false)
</script>

<button aria-pressed={on} onclick={() => on = !on}>{label}: {if on { "on" } else { "off" }}</button>
