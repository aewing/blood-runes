import { flushSync, hydrate, mount, unmount } from 'svelte';
const components = import.meta.glob('./*.svelte');
Object.assign(window, { flushSync, unmount, show: async (name, props = {}, options = {}) => mount((await components[`./${name}.svelte`]()).default, { target: document.body, props, ...options }) });
window.hydrate_page = async () => hydrate((await components['./Page.svelte']()).default, { target: document.body, props: { title: 'Hello' } });
document.body.dataset.ready = '';
