<script lang="blood">
	import Box from './Box.svelte'

	struct Group { name: str, parts: Vec<str>, note: Option<str> }

	let groups: Vec<Group> = $state([
		Group { name: "a", parts: ["1", "2"], note: .None },
		Group { name: "b", parts: [], note: .Some("n") },
		Group { name: "c", parts: ["3"], note: .None },
	])
	let mark: str = $state("!")
</script>

<button id="mark" onclick={() => mark.push("!")}>mark</button>
<button id="first" onclick={() => { let _ = groups.remove(0) ?? return }}>first</button>
<button id="turn" onclick={() => groups.reverse()}>turn</button>
{#each groups as group, i (group.name)}
	{@const title = "${group.name}$mark"}
	<Box label={title} onclose={() => groups.retain({ other => other.name != group.name })}>
		{i}:{#each group.parts as part, j}<i onclick={() => group.parts[j].push(mark)} role="button" tabindex="0" onkeydown={() => {}}>{part}{title}</i>{:else}<u>empty</u>{/each}
		{#if group.note is .Some(note)}<em>{note}{note.len()}</em>{:else}<s>{group.parts[0]}</s>{/if}
	</Box>
{/each}
