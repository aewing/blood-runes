<script lang="blood">
	import Header from '$lib/Header.svelte'
	import Card from 'parts/Card.svelte'
	import Local from "../lib/Local.svelte";
	import Old from '$lib/Old.svelte'
	import { mark, log as write } from 'parts/tools'
	let title = $state("a")
	let level = $state(1)
	let fallback = $state(2)
	let label = $state("b")
</script>

<Header {title} {level} />
<Card {title} value={fallback} />
<Local {title} {level} />
<Old first={level} second={level} third={level} fourth={level} />
<p use:mark onclick={() => write(label)}>{fallback}</p>
