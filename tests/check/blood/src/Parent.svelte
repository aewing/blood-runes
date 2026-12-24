<script lang="ts">
	import Typed from './Typed.svelte';
	import Counter from './Counter.svelte';
	let value = $state(1);
</script>
<Typed points={[{ x: 1 }]} bind:value onpick={(point, is) => point.x + 1} />
<Typed points={[{ x: '1' }]} size="3" onpick={(point) => point.y} />
<Typed points={[]} bind:size={value} onpick={() => {}}>{#snippet row(point, i)}{point.label.length} {i.foo}{/snippet}</Typed>
<Typed onpick={() => {}} />
<Counter start={1} />
