<script lang="ts">
	import { onMount } from 'svelte';
	let unused = 1;
	let maybe: string | undefined = Math.random() > 0.5 ? 'a' : undefined;
	onMount(() => maybe.length);
	let n: number = '';
	function any(x) {
		return x;
	}
</script>

{n}{any(1)}
<p class="a">a</p>

<style>
	.b {
		color: red;
	}
</style>
