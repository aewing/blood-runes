<script>
	import { repository } from '#lib/pages.js';

	/** @type {{ name: string, source: string, component: import('svelte').Component }} */
	let { name, source, component: Example } = $props();
</script>

<figure>
	<div class="running" role="group" aria-label="{name}, running">
		<Example />
	</div>
	<div class="source">{@html source}</div>
	<figcaption><a href="{repository}/blob/master/docs/examples/{name}.svelte">{name}.svelte</a></figcaption>
</figure>

<style>
	figure {
		container-type: inline-size;
		margin: 0 0 1.5rem;
		border: 1px solid var(--edge);
		border-radius: 6px;
		overflow: hidden;
	}

	.running {
		padding: 1.25rem 1rem;
		border-bottom: 1px solid var(--edge);
	}

	.running :global {
		button,
		input:not([type]) {
			font: inherit;
			color: inherit;
			background: var(--raised);
			border: 1px solid var(--stone);
			padding: 0.25rem 0.75rem;
		}

		button:not(:disabled) {
			cursor: pointer;
		}

		button:not(:disabled):hover {
			border-color: var(--blood);
		}

		button:disabled {
			opacity: 0.55;
		}

		input[type='range'],
		input[type='checkbox'] {
			accent-color: var(--blood);
			height: 1.5rem;
		}

		input[type='checkbox'] {
			flex: none;
			width: 1.5rem;
			margin: 0;
		}

		.bars {
			color: var(--bar-blood);
		}

		ul {
			padding: 0;
		}

		dl,
		p:last-child {
			margin-bottom: 0;
		}
	}

	.source :global(.shiki) {
		background: var(--raised) !important;
		padding: 1rem;
		line-height: 1.55;
		max-height: 28rem;
		overflow: auto;
		margin: 0;
		border: 0;
	}

	figcaption {
		border-top: 1px solid var(--edge);
		padding: 0.375rem 1rem;
		font-size: 0.9375rem;
	}

	/* Next to each other where both have room. */
	@container (min-width: 52rem) {
		.running {
			float: right;
			width: 21rem;
			border-bottom: 0;
		}

		.source {
			margin-right: 21rem;
			border-right: 1px solid var(--edge);
		}

		figcaption {
			clear: both;
		}
	}
</style>
