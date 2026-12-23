/** The pages of the documentation, in their order. The descriptions are for search results and shared links. */
export const pages = [
	{ slug: 'getting-started', title: 'Getting started', description: 'Install Blood Runes and give it to Vite or SvelteKit in place of svelte/compiler.' },
	{ slug: 'questions', title: 'Questions', description: 'Why Blood Runes exists, how code written by AI is checked, how it compares with the Rust ports, and which libraries work.' },
	{ slug: 'api', title: 'API', description: 'The functions of the blood-runes package. They are those of svelte/compiler, with the same options, and they work in Node and in browsers.' },
	{ slug: 'blood-components', title: 'Blood components', description: 'Write the script of a Svelte component in Blood, which becomes WebAssembly. With running examples, sizes and times, and what does not work.' },
	{ slug: 'command', title: 'The runes command', description: 'Compile whole folders of Svelte components with one native program, on every thread and without Node.' },
	{ slug: 'differences', title: 'What differs', description: "Where Blood Runes does something else than Svelte 5.63.0, and why. Everywhere else the output is the same, byte for byte." },
	{ slug: 'checks', title: 'How it is checked', description: "How Blood Runes is compared with Svelte's own compiler: code, source maps, CSS, warnings, errors and Svelte's own tests." },
	{ slug: 'benchmarks', title: 'Benchmarks', description: "Blood Runes and Svelte's compiler timed on 1,213 published components and on a whole Vite build, and how to run both yourself." }
];

export const repository = 'https://github.com/aewing/blood-runes';

/** Where the site is. Shared links and search engines need whole addresses. */
export const address = 'https://aewing.github.io/blood-runes';
