<script>
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { repository } from '#lib/pages.js';
	import logo from '../../../assets/logo-dark.svg';

	let { children } = $props();
	const front = $derived(page.route.id === '/');
</script>

<a class="skip" href="#content">Skip to the content</a>
<!-- the rough edges of the stamps -->
<svg class="hidden" aria-hidden="true">
	{#each [3, 11, 29] as seed, i (seed)}
		<filter id="ink-{i + 1}" x="-12%" y="-25%" width="124%" height="150%" color-interpolation-filters="sRGB">
			<feTurbulence type="fractalNoise" baseFrequency="0.055 0.085" numOctaves="2" {seed} result="noise" />
			<feDisplacementMap in="SourceGraphic" in2="noise" scale="3.4" xChannelSelector="R" yChannelSelector="G" />
		</filter>
	{/each}
</svg>

<header class="band">
	{#if !front}<a class="logo" href={resolve('/')}><img src={logo} alt="Blood Runes" width="162" height="40" /></a>{/if}
	<nav aria-label="Site">
		<a href={resolve('/docs/getting-started/')}>docs</a>
		<a href={resolve('/docs/benchmarks/')}>benchmarks</a>
		<a href={resolve('/docs/questions/')}>questions</a>
		<a class="arrow" href={repository}>github</a>
	</nav>
</header>

{@render children()}

<footer class="band">
	<p>made by <a href="https://vibes.dev">VIBES DEV</a> · MIT licence · this site is compiled by Blood Runes</p>
	<p>an independent project, not affiliated with <a href="https://svelte.dev">Svelte</a> or <a href="https://blood-lang.org">Blood</a></p>
</footer>

<style>
	header {
		position: relative;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem 2rem;
		min-height: 4.5rem;
		padding-block: 0.75rem;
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
		flex-wrap: wrap;
		gap: 0 2.5ch;
		margin-left: auto;
	}

	nav a {
		color: var(--ink-soft);
		text-decoration: none;
		padding: 0.5rem 0;
	}

	nav a:hover {
		color: #fff;
	}

	footer {
		margin-top: 7rem;
		padding-block: 2rem 3rem;
		text-align: center;
		color: var(--ink-soft);
	}

	footer p {
		margin: 0;
		text-wrap: balance;
	}

	footer a {
		color: var(--ink);
	}

	.skip {
		position: absolute;
		left: -99rem;
	}

	.skip:focus {
		left: 1rem;
		top: 1rem;
		z-index: 3;
		background: var(--ground);
		padding: 0.5rem 1rem;
	}

	@media (max-width: 40rem) {
		nav {
			gap: 0 1.6ch;
			margin-left: 0;
		}
	}
</style>
