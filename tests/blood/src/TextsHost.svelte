<script>
	import { flushSync, mount } from 'svelte';
	import Counter from '../../../docs/examples/Counter.svelte';
	import Texts from './Texts.svelte';

	let { texts } = $props();
	// reading the size of the second one makes another component in Blood, while this one's props are being passed
	const named = [
		{ name: 'first', size: 1 },
		{
			name: 'second',
			get size() {
				const target = document.createElement('div');
				mount(Counter, { target });
				flushSync();
				target.querySelector('button').click();
				flushSync();
				return target.textContent.length;
			}
		},
		{ name: 'third', size: 3 }
	];
</script>

<Texts {texts} {named} />
