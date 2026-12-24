<script lang="ts">
	let count = 0;
	const { a } = $props();
	const copy = $state(a);
</script>

<!-- svelte-ignore element_invalid_self_closing_tag -->
<span />
<span />
<p class="b">{count}{copy}</p>
<img src="x.png" />

<style>
	.b { color: red; }
	.c { color: blue; }
	p > .c,
	.b { color: green; }
</style>
