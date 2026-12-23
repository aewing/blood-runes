<script lang="blood">
	import Plain from './Plain.svelte'
	import Counter from './Counter.svelte'
	import { save, tip } from './outside.js'
	import * as store from './outside.js'

	struct Person { name: str, age: u32 }

	let people: Vec<Person> = $state([Person { name: "Ada", age: 36 }, Person { name: "Bob", age: 41 }])
	let chosen: Option<Person> = $state(.None)
	let color: str = $state("red")
	let width: f64 = $state(0.0)
	let big: u64 = $state(9007199254740993)
	let key: str = $state("")

	$effect {
		if chosen is .Some(person) { save(person.name, person.age) }
	}
	$effect.pre { store.count(people.len()) }

	fn older(by: u32) {
		for person in mut people { person.age += by }
	}
</script>

<svelte:head><title>{people.len()} people</title></svelte:head>
<svelte:window onkeydown={(e) => { if e.key == "x" { e.preventDefault(); key = "${e.key} ${e.shiftKey}" } }} />

<Plain {people} count={people.len()} onolder={older} onchoose={(person: Person) => chosen = .Some(person)}>
	{#snippet item(person: Person, i: i64)}
		<strong style:color style="border-width: {i}px">{person.name.ascii_upper_str()} {i}</strong>
		{#if person.age > 40}<small>old</small>{/if}
	{/snippet}
	<p use:tip={color}>{color} {key}</p>
</Plain>
{#if chosen is .Some(person)}
	{@const years = person.age + 1}
	<p id="chosen">{person.name} will be {years}</p>
	<button id="rename" onclick={() => people[0].name = person.name}>rename</button>
{:else}
	<p id="chosen">nobody</p>
{/if}
<p id="big">{big}</p>
{#key color}<p id="key">{@html "<b>${color}</b>"}</p>{/key}
<select bind:value={color}><option>red</option><option>blue</option></select>
<div bind:clientWidth={width} id="width">{width > 0.0}</div>
{#each 0..3 as n}<button class="n" onclick={() => older(n.to_u32())}>{n * n}</button>{/each}
<Counter />
