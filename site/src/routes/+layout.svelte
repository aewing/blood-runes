<script>
	import '@fontsource/grenze/600.css';
	import '@fontsource-variable/source-sans-3/wght.css';
	import '@fontsource-variable/source-code-pro/wght.css';
	import '../app.css';
	import { resolve } from '$app/paths';
	import { repository } from '#lib/pages.js';
	import light from '../../../assets/logo.svg';
	import dark from '../../../assets/logo-dark.svg';

	let { children } = $props();
</script>

<a class="skip" href="#content">Skip to the content</a>
<header>
	<a class="logo" href={resolve('/')}>
		<picture>
			<source media="(prefers-color-scheme: dark)" srcset={dark} />
			<img src={light} alt="Blood Runes" width="178" height="44" />
		</picture>
	</a>
	<nav aria-label="Site">
		<a href={resolve('/docs/getting-started/')}>Docs</a>
		<a href={resolve('/docs/benchmarks/')}>Benchmarks</a>
		<a href={repository}>GitHub</a>
	</nav>
</header>

{@render children()}

<footer>
	<p>Open source under the MIT licence, and maintained by <a href="https://vibes.dev">VIBES DEV LLC</a>. Not an official project of <a href="https://svelte.dev">Svelte</a> or <a href="https://github.com/anomalyco/blood">Blood</a>.</p>
</footer>

<style>
	header,
	footer {
		max-width: 76rem;
		margin: 0 auto;
		padding: 1.25rem 1.5rem;
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 2rem;
	}

	.logo,
	.logo img {
		display: block;
	}

	.logo img {
		margin-left: -3px;
	}

	nav {
		display: flex;
		gap: 1.5rem;
	}

	nav a {
		color: inherit;
		text-decoration: none;
		padding: 0.5rem 0;
	}

	nav a:hover {
		text-decoration: underline;
	}

	footer {
		margin-top: 4rem;
		color: var(--ink-soft);
	}

	.skip {
		position: absolute;
		left: -99rem;
	}

	.skip:focus {
		left: 1rem;
		top: 1rem;
		z-index: 1;
		background: var(--raised);
		padding: 0.5rem 1rem;
	}
</style>
