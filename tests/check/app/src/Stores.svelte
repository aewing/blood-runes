<script lang="ts">
	import { writable } from 'svelte/store';
	import { shape } from './lib/numbers';

	const good = writable(1);
	const label: string = $good;
</script>

<p>{$shape.name} {label}</p>
<button onclick={() => ($good = 'two')}>{$shape}</button>
