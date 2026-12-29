<script lang="ts">
	let { amount }: { amount: number } = $props();
</script>

<b>{amount.toFixed(2)} €</b>
