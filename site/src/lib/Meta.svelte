<script>
	import { address } from './pages.js';

	/** @type {{ title: string, description: string, path?: string, type?: 'website' | 'article' }} */
	let { title, description, path = '/', type = 'article' } = $props();
	const name = 'Blood Runes';
</script>

<!-- What browsers, search engines and shared links show. X reads the og: tags for all but the kind of card. -->
<svelte:head>
	<title>{type === 'website' ? `${name}: ${title}` : `${title} · ${name}`}</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={address + path} />
	<meta property="og:site_name" content={name} />
	<meta property="og:type" content={type} />
	<meta property="og:title" content={type === 'website' ? `${name}: ${title}` : title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={address + path} />
	<meta property="og:image" content="{address}/share.png" />
	<meta property="og:image:type" content="image/png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="A blood rune beside the words: Blood Runes, the Svelte 5 compiler, written in Blood" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>
