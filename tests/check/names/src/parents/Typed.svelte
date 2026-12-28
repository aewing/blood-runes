<script lang="ts">
	import { Row, Card, log, type Entry } from '$lib';
	import Header from '$lib/Header.svelte';
	import Other from '../other/Header.svelte';
	import Local from 'parts/Local.svelte';
	import Old from '../lib/Old.svelte';
	let size = $state(1);
	let title = 'a';
	const entry: Entry = { id: 1, title };
	let old: Old;
</script>

<Row {size} label="a" items={[{ id: 1, name: 'a', end: 1 }]} bind:value={size} onpick={(id) => log(id)}>
	{#snippet row(word)}{word.length}{/snippet}
</Row>
<Card {title} {entry} bind:value={size}>{#snippet footer(word)}{word}{/snippet}</Card>
<Header {title} level={size} />
<Other {title} level={size} />
<Local {title} level={size} options={{ deep: 1 }} />
<Old bind:this={old} first={size} second={size} third={1} fourth={2} />
<button onclick={() => old.reset()}>a</button>
