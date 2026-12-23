<script lang="blood">
	let { given }: { given: Option<i64> } = $props()
	let whole: i64 = $state(3)
	let maybe: Option<f64> = $state(.Some(1.5))
	let list: Vec<str> = $state(["b"])
</script>

<input id="whole" type="number" bind:value={whole} />
<input id="maybe" type="number" bind:value={maybe} />
<select multiple bind:value={list}><option>a</option><option>b</option></select>
<p>{given is .None} {whole} {maybe} {list.len()}</p>
