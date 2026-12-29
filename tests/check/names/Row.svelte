<script lang="blood">
	struct Item { id: i64, name: str, end: u64 }
	struct Inner { key: str, end: u64 }
	enum Way { Up, None, Less }
	let { size = 1, label: text, items, value = $bindable(0), onpick, row, children }: {
		size: i64
		label: str
		items: Vec<Item>
		value: i64
		onpick: (i64) -> ()
		row: Option<Snippet<[str]>>
		children: Option<Snippet>
	} = $props()
	let inner: Inner = $state(Inner { key: "", end: 1 })
	let way: Way = $state(.Up)
	fn Inner.grow(mut inner: Inner) { inner.end += 1 }
	fn count(range: std.Range, last: Option<Inner>) -> u64 {
		if last is .None { return 0 }
		match "a".cmp("b") { .Less => { return 1 }, _ => {} }
		range.end + inner.end + (last ?? inner).end
	}
	fn turn() {
		inner.grow()
		way = if way is .Up { .None } else { .Less }
	}
</script>

<input onkeydown={(event) => inner.key = event.key} title={inner.key} />
<button onclick={() => { turn(); onpick(size) }}>{text} {value} {count(0..3, .None)}</button>
{#each items as item, i (item.id)}{i}{item.name}{item.end}{/each}
{#if way is .Less}{#if row}{@render row(text)}{/if}{/if}
{#if children}{@render children()}{/if}
