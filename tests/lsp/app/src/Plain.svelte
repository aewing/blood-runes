<script>
	import Row from './lib/Row.svelte';
	import { make } from './lib/shapes';

	/** @type {string} */
	let name = 'line';
	const shape = make(name);
</script>

<Row {shape} label={name}><b>{shape.name}</b></Row>
