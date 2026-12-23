import { flushSync, mount, unmount } from 'svelte';
const components = import.meta.glob('./*.svelte');
Object.assign(window, { flushSync, unmount, show: async (name, props = {}, options = {}) => mount((await components[`./${name}.svelte`]()).default, { target: document.body, props, ...options }) });
document.body.dataset.ready = '';
