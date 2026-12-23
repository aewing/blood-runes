<script>
	import Live from '#lib/Live.svelte';
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Results from '#lib/Results.svelte';
	import { pages, repository } from '#lib/pages.js';

	let { data } = $props();
	const at = $derived(pages.findIndex(({ slug }) => slug === data.page.slug));
	const next = $derived(pages[at + 1]);
</script>

<Meta title={data.page.title} description={data.page.description} path="/docs/{data.page.slug}/" />

<div class="docs">
	<nav aria-label="Documentation">
		{#each pages as { slug, title } (slug)}
			<a href={resolve(`/docs/${slug}/`)} aria-current={slug === data.page.slug ? 'page' : undefined}>{title}</a>
		{/each}
	</nav>
	<main id="content">
		<article>
			{#each data.parts as { example, html }, i (`${data.page.slug} ${i}`)}
				{#if example}<Live name={example} source={html} component={data.examples[example]} />{:else}{@html html}{/if}
			{/each}
			{#if data.benchmark}<Results benchmark={data.benchmark} />{/if}
		</article>
		<p class="after">
			{#if next}<a href={resolve(`/docs/${next.slug}/`)}>Next: {next.title}</a>{/if}
			<a href="{repository}/edit/master/docs/{data.page.slug}.md">Edit this page</a>
		</p>
	</main>
</div>

<style>
	.docs {
		display: grid;
		grid-template-columns: 13rem minmax(0, 1fr);
		gap: 2rem 4rem;
		max-width: 76rem;
		margin: 0 auto;
		padding: 2rem 1.5rem 0;
	}

	nav {
		position: sticky;
		top: 1rem;
		align-self: start;
		display: grid;
	}

	nav a {
		color: var(--ink-soft);
		text-decoration: none;
		padding: 0.375rem 0.875rem;
		border-left: 3px solid var(--edge);
	}

	nav a:hover {
		color: var(--ink);
	}

	nav a[aria-current] {
		color: var(--ink);
		font-weight: 600;
		border-color: var(--blood);
	}

	/* Text has short lines. An example has its source and what it does next to each other. */
	article > :global(*:not(figure)),
	.after {
		max-width: 46rem;
	}

	article :global {
		h1 {
			font-size: 3rem;
			margin-bottom: 1.25rem;
		}

		h2 {
			font-size: 1.75rem;
			margin: 2.5rem 0 0.75rem;
		}

		p,
		ul {
			margin: 0 0 1rem;
		}

		ul {
			padding-left: 1.25rem;
		}

		li {
			margin-bottom: 0.375rem;
		}

		:not(pre) > code {
			background: var(--sunk);
			padding: 0.1em 0.35em;
			overflow-wrap: anywhere;
		}

		.shiki {
			background: var(--raised) !important;
			border: 1px solid var(--edge);
			padding: 1rem;
			margin: 0 0 1.25rem;
			overflow-x: auto;
			line-height: 1.55;
		}

		.table {
			overflow-x: auto;
			margin-bottom: 1.25rem;
		}

		td:first-child code {
			white-space: nowrap;
		}
	}

	.after {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 1rem;
		margin-top: 3rem;
		border-top: 1px solid var(--edge);
		padding-top: 1rem;
	}

	@media (max-width: 56rem) {
		.docs {
			grid-template-columns: minmax(0, 1fr);
			padding-top: 0.5rem;
		}

		nav {
			position: static;
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
