<script>
	import Live from '#lib/Live.svelte';
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Results from '#lib/Results.svelte';
	import { copy_buttons } from '#lib/copy.js';
	import { groups, pages, repository } from '#lib/pages.js';

	let { data } = $props();
	const at = $derived(pages.findIndex(({ slug }) => slug === data.page.slug));
	const previous = $derived(pages[at - 1]);
	const next = $derived(pages[at + 1]);
</script>

<Meta title={data.page.title} description={data.page.description} path="/docs/{data.page.slug}/" />

{#snippet menu()}
	{#each groups as { title, pages } (title)}
		<p>{title}</p>
		<ul>
			{#each pages as { slug, title } (slug)}
				{@const current = slug === data.page.slug}
				<li>
					<a href={resolve(`/docs/${slug}/`)} aria-current={current ? 'page' : undefined}>{title}</a>
					{#if current && data.sections.length > 1}
						<ul class="sections">
							{#each data.sections as { id, title } (id)}<li><a href="#{id}">{@html title}</a></li>{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	{/each}
{/snippet}

<div class="docs">
	<nav class="wide" aria-label="Documentation">{@render menu()}</nav>
	{#key data.page.slug}
		<details class="narrow">
			<summary>Menu</summary>
			<nav aria-label="Documentation">{@render menu()}</nav>
		</details>
	{/key}
	<main id="content">
		<article {@attach copy_buttons}>
			{#each data.parts as { example, benchmark, html }, i (`${data.page.slug} ${i}`)}
				{#if example}<Live name={example} source={html} component={data.examples[example]} />{:else if benchmark}<Results {benchmark} />{:else}{@html html}{/if}
			{/each}
		</article>
		<div class="after">
			{#if previous}<a href={resolve(`/docs/${previous.slug}/`)}><small>Previous</small>{previous.title}</a>{/if}
			{#if next}<a class="next" href={resolve(`/docs/${next.slug}/`)}><small>Next</small>{next.title}</a>{/if}
		</div>
		<p class="edit"><a href="{repository}/edit/master/docs/{data.page.slug}.md">Improve this page on GitHub</a></p>
	</main>
</div>

<style>
	.docs {
		display: grid;
		grid-template-columns: 14rem minmax(0, 1fr);
		gap: 2rem 4rem;
		max-width: 76rem;
		margin: 0 auto;
		padding: 2rem 1.5rem 0;
	}

	.wide {
		position: sticky;
		top: 0;
		align-self: start;
		max-height: 100vh;
		overflow-y: auto;
		padding: 1rem 0;
		margin-top: -1rem;
	}

	.narrow {
		display: none;
	}

	nav p {
		margin: 0 0 0.375rem;
		font-weight: 600;
	}

	nav ul {
		list-style: none;
		margin: 0 0 1.5rem;
		padding: 0;
	}

	nav a {
		display: block;
		color: var(--ink-soft);
		text-decoration: none;
		padding: 0.25rem 0.875rem;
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

	nav .sections {
		margin: 0;
		font-size: 0.9375rem;
		line-height: 1.4;
	}

	nav .sections a {
		padding-left: 1.75rem;
	}

	/* Text has short lines. An example has its source and what it does next to each other. */
	article > :global(*:not(figure)),
	.after,
	.edit {
		max-width: 46rem;
	}

	article > :global(:is(p, ul)) {
		max-width: 42rem;
	}

	article :global {
		h1 {
			font-size: 3rem;
			margin-bottom: 1.25rem;
		}

		h2 {
			font-size: 1.75rem;
			margin: 3rem 0 0.75rem;
		}

		h3 {
			font-size: 1.375rem;
			margin: 2rem 0 0.5rem;
		}

		:is(h2, h3) a {
			color: inherit;
			text-decoration: none;
		}

		:is(h2, h3) a:hover::after {
			content: ' #';
			color: var(--blood);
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

		:is(h1, h2, h3) code {
			font-size: 0.8em;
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
		margin-top: 3.5rem;
		border-top: 1px solid var(--edge);
		padding-top: 1.25rem;
	}

	.after small {
		display: block;
		color: var(--ink-soft);
	}

	.after a {
		font-weight: 600;
		text-decoration: none;
	}

	.after a:hover {
		text-decoration: underline;
	}

	.next {
		margin-left: auto;
		text-align: right;
	}

	.edit {
		margin: 1.5rem 0 0;
		font-size: 0.9375rem;
	}

	@media (max-width: 56rem) {
		.docs {
			grid-template-columns: minmax(0, 1fr);
			padding-top: 0.5rem;
		}

		.wide {
			display: none;
		}

		.narrow {
			display: block;
			border: 1px solid var(--edge);
			background: var(--raised);
		}

		.narrow summary {
			cursor: pointer;
			font-weight: 600;
			padding: 0.625rem 1rem;
		}

		.narrow nav {
			padding: 0.5rem 1rem 0;
		}

		.narrow nav a {
			padding-block: 0.375rem;
		}
	}
</style>
