<script lang="ts">
	let { value = 1 }: { value?: number } = $props();
</script>

<button onclick={() => value++}>{'★'.repeat(value)}</button>

<style>
	button {
		color: orange;
	}
</style>
