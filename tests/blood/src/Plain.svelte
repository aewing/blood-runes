<script lang="ts">
	import type { Snippet } from 'svelte';
	let { people, count, onolder, onchoose, item, children }: { people: { name: string; age: number }[]; count: number; onolder: (by: number) => void; onchoose: (person: any) => void; item: Snippet<[any, number]>; children: Snippet } = $props();
</script>

<h3>{count}: {people.map((person) => `${person.name} ${person.age}`).join(', ')}</h3>
<button id="older" onclick={() => onolder(10)}>older</button>
<button id="wrong" onclick={() => onolder('ten' as any)}>wrong</button>
{#each people as person, i}<div role="button" tabindex="0" onkeydown={() => {}} onclick={() => onchoose(person)}>{@render item(person, i)}</div>{/each}
{@render children()}
