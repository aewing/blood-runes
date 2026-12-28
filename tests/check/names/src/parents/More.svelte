<script lang="blood">
	import Plain from '../lib/Plain.svelte'
	import Named from '../lib/Named.svelte'
	import Whole from '../lib/Whole.svelte'
	import Nested from '$lib/Nested.svelte'
	let one = $state(1)
	let list: Vec<i64> = $state([])
</script>

<Plain {one} two={2} />
<Named class="a" />
<Whole {list} first={1} />
<Nested depth={1} />
