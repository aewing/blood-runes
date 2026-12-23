<script lang="blood">
	import { flip } from 'svelte/animate'

	struct Todo { id: i64, text: str, done: bool, tags: Vec<str> }
	enum Filter { All, Open, Done }

	let next: i64 = 3
	let text: str = $state("")
	let filter: Filter = $state(.All)
	let todos: Vec<Todo> = $state([
		Todo { id: 1, text: "Write \"Blood\"", done: true, tags: ["a", "b"] },
		Todo { id: 2, text: "Ship it 😀", done: false, tags: [] },
	])
	let visible: Vec<Todo> = $derived([todo.clone() for todo in todos if shows(todo)])
	let left: u64 = $derived(todos.len() - todos.filter({ todo => todo.done }).len())

	fn shows(todo: Todo) -> bool {
		match filter {
			.All => true
			.Open => !todo.done
			.Done => todo.done
		}
	}

	fn add() {
		if text.trim().is_empty() { return }
		todos.push(Todo { id: next, text: text.trim(), done: false, tags: [] })
		next += 1
		text = ""
	}

	fn toggle(id: i64) {
		for todo in mut todos { if todo.id == id { todo.done = !todo.done } }
	}

	fn remove(id: i64) { todos.retain({ todo => todo.id != id }) }
</script>

<input id="new" bind:value={text} onkeydown={(event) => if event.key == "Enter" { add() }} />
<button id="add" onclick={add} disabled={text.trim().is_empty()}>Add</button>
<p id="left">{left} {if left == 1 { "thing" } else { "things" }} left{#if left == 0}, well done{/if}</p>
<button id="all" class:active={filter is .All} onclick={() => filter = .All}>All</button>
<button id="open" class:active={filter is .Open} onclick={() => filter = .Open}>Open</button>
<button id="done" class:active={filter is .Done} onclick={() => { filter = .Done }}>Done</button>

<ul>
	{#each visible as todo, i (todo.id)}
		<li animate:flip class={["todo", if todo.done { "done" } else { "" }]} data-id={todo.id}>
			<b>{i + 1}</b>
			<input type="checkbox" checked={todo.done} onchange={() => toggle(todo.id)} />
			<span>{todo.text}</span>
			{#if todo.done}<i>done, {todo.text.len()} bytes</i>{:else if todo.tags.is_empty()}<i>no tags</i>{/if}
			{#each todo.tags as tag}<em>{tag}</em>{:else}<u>none</u>{/each}
			<button class="remove" onclick={() => remove(todo.id)}>x</button>
		</li>
	{:else}
		<li>Nothing here</li>
	{/each}
</ul>

<h2>Edit</h2>
{#each todos as todo (todo.id)}
	<input class="edit" bind:value={todo.text} /><input class="check" type="checkbox" bind:checked={todo.done} />
	{#each todo.tags as tag, j}<button class="tag" onclick={() => { let _ = todo.tags.remove(j) ?? "" }}>{tag}</button>{/each}
{/each}

<style>
	.active { font-weight: bold }
	.done { opacity: 0.5 }
</style>
