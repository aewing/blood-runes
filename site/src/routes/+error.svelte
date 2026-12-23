<script>
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { groups } from '#lib/pages.js';
</script>

<svelte:head>
	<title>{page.status === 404 ? 'Page not found' : 'Something went wrong'} · Blood Runes</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main id="content" class="band">
	{#if page.status === 404}
		<h1>This page doesn’t exist</h1>
		<p>It may have moved. These pages do exist:</p>
	{:else}
		<h1>Something went wrong</h1>
		<p>Reload the page, or try one of these:</p>
	{/if}
	<ul>
		<li><a href={resolve('/')}>Front page</a></li>
		{#each groups.flatMap(({ pages }) => pages) as { slug, title } (slug)}
			<li><a href={resolve(`/docs/${slug}/`)}>{title}</a></li>
		{/each}
	</ul>
</main>

<style>
	main {
		padding-block: 4rem;
	}

	h1 {
		font-size: clamp(1.75rem, 1.3rem + 2vw, 2.625rem);
	}

	ul {
		columns: 2 14rem;
		max-width: 36rem;
		padding-left: 1.25rem;
	}

	li {
		margin-bottom: 0.5rem;
	}
</style>
