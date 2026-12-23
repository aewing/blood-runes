<script>
	import { mount, tick, unmount } from 'svelte';
	import Editor from './Editor.svelte';
	import Example from './Example.svelte';
	import Tabs from './Tabs.svelte';

	/** @type {{ examples: Record<string, string>, first: Record<'source' | 'js' | 'server' | 'css', string> }} */
	let { examples, first } = $props();

	const tabs = { result: 'Result', js: 'Client JS', server: 'Server JS', css: 'CSS' };

	// svelte-ignore state_referenced_locally
	let chosen = $state(Object.keys(examples)[0]);
	// svelte-ignore state_referenced_locally
	let source = $state(examples[chosen]);
	let tab = $state('result');
	/** @type {undefined | { js?: string, server?: string, css?: string, warnings?: string[], error?: string, time?: number, problems: any[] }} */
	let result = $state.raw();
	let status = $state('');
	/** The editor's module, when it is there. It colours the results as well. */
	let monaco = $state.raw();
	/** @type {HTMLElement | undefined} */
	let stage = $state();

	/** @type {Promise<any[]> | undefined} */
	let loading;
	/** The compiler and the runtime of Svelte. Both are only loaded when something is changed. */
	function load() {
		if (!loading) {
			status = 'Loading the compiler…';
			loading = Promise.all([import('blood-runes'), import('svelte/internal/client')]);
			loading.then(
				() => (status = ''),
				() => {
					status = 'The compiler didn’t load. Check your connection, then edit the code to try again.';
					loading = undefined;
				}
			);
		}
		return loading;
	}

	/** What a component without runes imports. It turns that mode on in the runtime. */
	const legacy_flag = "import 'svelte/internal/flags/legacy';\n";

	/** @type {Editor} */
	let editor;
	/** Puts the chosen example in the editor. */
	function restart() {
		editor.prepare();
		source = examples[chosen];
		update().catch(() => {});
	}

	let running = 0;
	async function update() {
		const run = ++running;
		const [{ compile }, runtime] = await load();
		if (run !== running) return;
		const options = { filename: 'App.svelte', discloseVersion: false };
		try {
			const start = performance.now();
			const { js, css, warnings, blood } = compile(source, options);
			const time = performance.now() - start;
			const server = compile(source, { ...options, generate: 'server' }).js.code;
			result = { is_blood: !!blood, js: js.code, css: css?.code ?? '', server, time, problems: warnings, warnings: warnings.map((warning) => `${warning.message.split('\n')[0]} (line ${warning.start?.line ?? 1})`) };
		} catch (error) {
			const line = error.start ? ` (line ${error.start.line})` : '';
			result = { error: `${error.message.split('\n')[0]}${line}`, problems: [{ start: error.start, end: error.end, message: error.message, code: error.code, error: true }] };
		}
		if (result.js?.includes(legacy_flag)) await import('svelte/internal/flags/legacy');
		await tick();
		if (run === running) await show(runtime);
	}

	/** @type {undefined | (() => void)} */
	let stop;
	/** Runs the component in the page. */
	async function show(runtime) {
		stop?.();
		stop = undefined;
		if (!stage || !result?.js) return;
		stage.textContent = '';
		if (result.is_blood) {
			stage.textContent = 'Blood components can’t run in this playground, because turning Blood into WebAssembly takes Clang, a native program. The other tabs show the JavaScript around the Blood code, and the “Blood components” page has live examples.';
			return;
		}
		// a module made from text can't import, so it gets the runtime this way. This page has set it up already
		globalThis.__svelte_runtime = runtime;
		const code = result.js.replace("import 'svelte/internal/init-operations';\n", '').replace(legacy_flag, '').replace(/^import \* as \$ from 'svelte\/internal\/client';$/m, 'const $ = globalThis.__svelte_runtime;');
		if (/^import\b/m.test(code)) {
			stage.textContent = 'This component has imports. The playground can compile it, but not run it.';
			return;
		}
		const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
		const style = document.createElement('style');
		style.textContent = result.css ?? '';
		document.head.append(style);
		let component;
		stop = () => {
			style.remove();
			if (component) unmount(component);
		};
		try {
			const { default: App } = await import(/* @vite-ignore */ url);
			component = mount(App, { target: stage });
		} catch (error) {
			stage.textContent = `The component stopped with an error: ${error.message}`;
		} finally {
			URL.revokeObjectURL(url);
		}
	}

	$effect(() => () => stop?.());

	const languages = { js: 'javascript', server: 'javascript', css: 'css' };
	/** Shows code, with colours once they are known. */
	function code(node) {
		const text = result[tab];
		node.textContent = text;
		let current = true;
		monaco?.editor.colorize(text, languages[tab], { tabSize: 2 }).then((html) => {
			if (current) node.innerHTML = html;
		});
		return () => (current = false);
	}
</script>

<div class="playground">
	<div class="editor">
		<div class="bar">
			<span aria-hidden="true">App.svelte</span>
			{#if source !== examples[chosen]}<button onclick={restart}>Undo</button>{/if}
			<select aria-label="Example" onpointerenter={() => editor.prepare()} bind:value={chosen} onchange={restart}>
				{#each Object.keys(examples) as name (name)}<option>{name}</option>{/each}
			</select>
		</div>
		<Editor bind:this={editor} label="App.svelte" coloured={first.source} bind:value={source} bind:monaco problems={result?.problems} onfocus={() => load().catch(() => {})} oninput={() => update().catch(() => {})} />
	</div>

	<div class="output">
		<div class="bar"><Tabs {tabs} bind:value={tab} label="What to show" panel="panel" /></div>
		<div class="panel" id="panel" role="tabpanel" aria-labelledby="panel-{tab}" tabindex="0">
			{#if result?.error}
				<p class="error">{result.error}</p>
			{:else if tab !== 'result'}
				{#if result?.[tab]}
					<pre {@attach code}></pre>
				{:else if result}
					<p class="none">This component has no styles.</p>
				{:else}
					{@html first[tab]}
				{/if}
			{/if}
			<div class="stage" hidden={tab !== 'result' || !!result?.error}>
				{#if result}
					<div bind:this={stage}></div>
				{:else}
					<Example />
				{/if}
			</div>
		</div>
		<p class="status" aria-live="polite">
			{#if status}
				{status}
			{:else if result?.error}
				Blood Runes gives the same message as Svelte, at the same place.
			{:else if result?.time !== undefined}
				Compiled in {result.time.toFixed(1)} ms.
				{#if result.warnings?.length}{result.warnings.join(' ')}{/if}
			{:else if !result}
				Edit the code. Blood Runes compiles it right here in your browser.
			{/if}
		</p>
	</div>
</div>

<style>
	.playground {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		height: 34rem;
		border: 1px solid var(--edge);
	}

	.editor,
	.output {
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	.output {
		border-left: 1px solid var(--edge);
	}

	.bar {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.75rem;
		height: 3.25rem;
		padding: 0 0.75rem 0 1.1rem;
		border-bottom: 1px solid var(--edge);
	}

	.bar > span {
		margin-right: auto;
	}

	.bar > :is(button, select) {
		font: inherit;
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--edge);
		min-height: 2rem;
		padding: 0 0.5rem;
		cursor: pointer;
	}

	.bar > :is(button, select):hover {
		border-color: #6b6760;
	}

	.bar > button {
		color: var(--blood);
		background: none;
		border-color: transparent;
	}

	.panel:focus-visible {
		outline-offset: -3px;
	}

	.panel {
		flex: 1;
		overflow: auto;
		padding: 1.1rem;
	}

	pre {
		margin: 0;
		tab-size: 2;
	}

	.none,
	.error {
		margin: 0;
	}

	.error {
		color: var(--blood);
	}

	.status {
		margin: 0;
		padding: 0.6rem 1.1rem;
		border-top: 1px solid var(--edge);
		color: var(--ink-soft);
	}

	@media (max-width: 48rem) {
		.playground {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: 22rem 22rem;
			height: auto;
		}

		.output {
			border-left: 0;
			border-top: 1px solid var(--edge);
		}

		.output .bar :global(.tabs) {
			gap: 1.5ch;
			font-size: 0.875rem;
		}
	}
</style>
