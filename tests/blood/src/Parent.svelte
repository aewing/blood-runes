<script>
	import Child from './Child.svelte';
	let start = $state(2);
	let value = $state(1);
	let points = $state([{ x: 1.5, y: 2, name: 'one' }, { x: 3, y: 4 }]);
	let log = $state([]);
</script>

<button id="start" onclick={() => start++}>{start}</button>
<button id="move" onclick={() => (points[0].x += 1)}>move</button>
<output>{log.join('; ')}</output>
<i id="value">{value}</i>
<Child {start} {points} bind:value title="Hi" onpick={(i, point) => log.push(`${i} ${JSON.stringify(point)}`)} onmaybe={(text) => log.push(text)}>
	<b id="inner">{start} from JavaScript</b>
	{#snippet row(point, i)}<em>{i}:{point.name ?? '-'}</em>{/snippet}
</Child>
<Child {start} onpick={() => {}}>two</Child>
