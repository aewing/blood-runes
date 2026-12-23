<script>
	import Live from '#lib/Live.svelte';
	import Meta from '#lib/Meta.svelte';
	import { resolve } from '$app/paths';
	import Results from '#lib/Results.svelte';
	import { copy_buttons } from '#lib/copy.js';
	import { Current } from '#lib/current.svelte.js';
	import Stone from '#lib/Stone.svelte';
	import { groups, pages, repository } from '#lib/pages.js';

	let { data } = $props();
	const at = $derived(pages.findIndex(({ slug }) => slug === data.page.slug));
	const previous = $derived(pages[at - 1]);
	const next = $derived(pages[at + 1]);
	const reading = new Current(() => data.sections.map(({ id }) => id));
</script>

<Meta title={data.page.title} description={data.page.description} path="/docs/{data.page.slug}/" />

{#snippet menu()}
	{#each groups as { title, pages } (title)}
		<p>{title}</p>
		<ul>
			{#each pages as { slug, title } (slug)}
				<li>
					<a href={resolve(`/docs/${slug}/`)} aria-current={slug === data.page.slug ? 'page' : undefined}>{title}</a>
					{#if slug === data.page.slug && data.sections.length > 1}
						<ul class="sections">
							{#each data.sections as { id, title } (id)}<li><a href="#{id}">{@html title}</a></li>{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	{/each}
{/snippet}

<main id="content">
	<div class="title band">
		<h1>{@html data.heading}</h1>
		<p>{@html data.lead}</p>
		<div class="stone"><Stone /></div>
	</div>

	<div class="docs band">
		<nav class="wide" aria-label="Documentation">{@render menu()}</nav>
		{#key data.page.slug}
			<details class="narrow">
				<summary>Menu</summary>
				<nav aria-label="Documentation">{@render menu()}</nav>
			</details>
		{/key}
		<div>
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
		</div>
		{#if data.sections.length > 1}
			<nav class="here" aria-label="On this page">
				<p>On this page</p>
				<ul>
					{#each data.sections as { id, title } (id)}<li><a href="#{id}" aria-current={reading.id === id ? 'true' : undefined}>{@html title}</a></li>{/each}
				</ul>
			</nav>
		{/if}
	</div>
</main>

<style>
	.title {
		position: relative;
		overflow: hidden;
		padding-block: 3rem;
		color: #fff;
		background: var(--field);
	}

	h1 {
		position: relative;
		z-index: 1;
		font-size: clamp(2.5rem, 5vw, 3.5rem);
	}

	.title p {
		position: relative;
		z-index: 1;
		max-width: 44rem;
		margin: 1rem 0 0;
		font-size: 1.125rem;
	}

	.title :global(a) {
		color: inherit;
	}

	.title :global(:focus-visible) {
		outline-color: #fff;
	}

	.stone {
		position: absolute;
		top: -4rem;
		left: calc(50% + 17rem);
		width: 30rem;
	}

	.docs {
		display: grid;
		grid-template-columns: 12.5rem minmax(0, 44rem) 11rem;
		justify-content: space-between;
		gap: 2rem;
		padding-top: 3rem;
	}

	.wide,
	.here {
		position: sticky;
		top: 0;
		align-self: start;
		max-height: 100vh;
		overflow-y: auto;
		padding: 1rem 0;
		margin-top: -1rem;
	}

	.narrow,
	.wide .sections {
		display: none;
	}

	nav p {
		margin: 0 0 0.375rem;
		font-weight: 600;
	}

	nav ul {
		list-style: none;
		margin: 0 0 1.75rem;
		padding: 0;
	}

	nav a {
		display: block;
		color: var(--ink-soft);
		text-decoration: none;
		padding: 0.3125rem 0;
	}

	nav a:hover {
		color: var(--ink);
		text-decoration: underline;
	}

	nav a[aria-current] {
		color: var(--blood);
		font-weight: 600;
	}

	nav :focus-visible {
		outline-offset: -3px;
	}

	.here,
	nav .sections {
		font-size: 0.9375rem;
		line-height: 1.35;
	}

	nav .sections {
		margin: 0 0 0.5rem;
		padding-left: 1rem;
	}

	article :global {
		> :first-child,
		> :first-child > :first-child {
			margin-top: 0;
		}

		h2 {
			font-size: 2rem;
			margin: 3rem 0 0.75rem;
		}

		h3 {
			font-size: 1.5rem;
			margin: 2.25rem 0 0.5rem;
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
			margin: 0 0 1.125rem;
		}

		ul {
			padding-left: 1.25rem;
		}

		li {
			margin-bottom: 0.5rem;
		}

		li::marker {
			color: var(--blood);
		}

		:not(pre) > code {
			background: var(--sunk);
			border-radius: 3px;
			padding: 0.1em 0.35em;
			white-space: nowrap;
		}

		:is(h2, h3) code {
			font-size: 0.8em;
		}

		.table {
			overflow-x: auto;
			margin: 0 0 1.5rem;
		}

		th {
			color: var(--ink-soft);
			font-size: 0.9375rem;
		}

		td:first-child {
			min-width: 10rem;
		}
	}

	.after {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
		margin-top: 4rem;
	}

	.after a {
		border: 1px solid var(--edge);
		border-radius: 6px;
		padding: 0.75rem 1.125rem;
		font: 600 1.375rem / 1.2 var(--display);
		text-decoration: none;
	}

	.after a:hover {
		border-color: var(--blood);
	}

	.after small {
		display: block;
		margin-bottom: 0.25rem;
		color: var(--ink-soft);
		font: 400 0.9375rem 'Source Sans 3 Variable', system-ui, sans-serif;
	}

	.next {
		grid-column: 2;
		text-align: right;
	}

	.edit {
		margin: 1.5rem 0 0;
		font-size: 0.9375rem;
	}

	/* The sections of the page move into the menu. */
	@media (max-width: 75rem) {
		.docs {
			grid-template-columns: 12.5rem minmax(0, 44rem);
			justify-content: start;
			column-gap: 3.5rem;
		}

		.here {
			display: none;
		}

		.wide .sections {
			display: block;
		}

		.stone {
			left: 78%;
		}
	}

	@media (max-width: 56rem) {
		.docs {
			grid-template-columns: minmax(0, 44rem);
			justify-content: center;
			padding-top: 1.5rem;
		}

		.wide {
			display: none;
		}

		.narrow {
			display: block;
			border: 1px solid var(--edge);
			border-radius: 6px;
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

		.title {
			padding-block: 2rem;
		}

		.stone {
			display: none;
		}
	}

	@media (max-width: 40rem) {
		article :global {
			:not(pre) > code {
				white-space: normal;
				overflow-wrap: anywhere;
			}

			td:first-child code {
				white-space: nowrap;
			}

			td:first-child {
				min-width: 7rem;
			}
		}
	}
</style>
