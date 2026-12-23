<script>
	import { mount, tick, unmount } from 'svelte';
	import Editor from './Editor.svelte';
	import Example from './Example.svelte';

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

	function move(event) {
		const names = Object.keys(tabs);
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		if (!step) return;
		tab = names[(names.indexOf(tab) + step + names.length) % names.length];
		event.currentTarget.querySelector(`#tab-${tab}`).focus();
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
		<div class="tabs" role="tablist" aria-label="What to show" tabindex="-1" onkeydown={move}>
			{#each Object.entries(tabs) as [name, label] (name)}
				<button role="tab" id="tab-{name}" aria-selected={tab === name} aria-controls="panel" tabindex={tab === name ? 0 : -1} onclick={() => (tab = name)}>{label}</button>
			{/each}
		</div>
		<div class="panel" id="panel" role="tabpanel" aria-labelledby="tab-{tab}" tabindex="0">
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
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		height: 32rem;
		background: var(--raised);
		border: 1px solid var(--edge);
		border-radius: 8px;
		box-shadow: var(--shadow);
		overflow: hidden;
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

	.bar,
	.tabs {
		display: flex;
		align-items: stretch;
		height: 2.75rem;
		background: var(--sunk);
		flex: none;
	}

	.bar {
		align-items: center;
		gap: 0.75rem;
		padding: 0 0.5rem 0 1rem;
	}

	.bar span {
		margin-right: auto;
		font-weight: 600;
	}

	.bar :is(button, select) {
		font: inherit;
		font-size: 0.9375rem;
		color: inherit;
		background: var(--raised);
		border: 1px solid var(--edge);
		border-radius: 4px;
		min-height: 1.875rem;
		padding: 0 0.5rem;
		cursor: pointer;
	}

	.bar :is(button, select):hover {
		border-color: var(--stone);
	}

	.bar button {
		color: var(--blood);
		background: none;
		border-color: transparent;
	}

	.tabs button {
		font: inherit;
		color: var(--ink-soft);
		background: none;
		border: 0;
		border-bottom: 3px solid transparent;
		padding: 3px 1rem 0;
		cursor: pointer;
	}

	.tabs button:hover {
		color: var(--ink);
	}

	.tabs button[aria-selected='true'] {
		color: var(--ink);
		font-weight: 600;
		background: var(--raised);
		border-bottom-color: var(--blood);
	}

	.tabs button:focus-visible,
	.panel:focus-visible {
		outline-offset: -3px;
	}

	.panel {
		flex: 1;
		overflow: auto;
		padding: 1rem;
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
		padding: 0.5rem 1rem;
		border-top: 1px solid var(--edge);
		color: var(--ink-soft);
		font-size: 0.9375rem;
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

		.tabs button {
			padding-inline: 0.75rem;
		}
	}
</style>
