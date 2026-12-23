<script>
	let { label, children, onclose } = $props();
</script>

<div class="box"><b>{label}</b>{@render children()}<button class="close" onclick={onclose}>close</button></div>
