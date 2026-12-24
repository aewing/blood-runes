<script>
	import Legacy from './Legacy.svelte';
	/** @type {string} */
	let text = 1;
</script>

<Legacy name={1} on:pick={(event) => event.detail.length} let:doubled>{doubled.length}</Legacy>
<Legacy />
{text}
