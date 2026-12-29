/**
 * The pages of the documentation, in the order and the groups of the menu. The descriptions are for search
 * results and shared links.
 */
export const groups = [
	{
		title: 'Using it',
		pages: [
			{ slug: 'getting-started', title: 'Getting started', description: 'Install Blood Runes and use it in Vite or SvelteKit instead of svelte/compiler. It takes one package and one option.' },
			{ slug: 'blood-components', title: 'Blood components', description: 'Write the script of a Svelte component in Blood and compile it to WebAssembly. With live examples, sizes, speeds and limits.' },
			{ slug: 'command', title: 'The runes command', description: 'Compile whole folders of Svelte components with one native program that uses every CPU thread and does not need Node.' },
			{ slug: 'type-checking', title: 'Type checking', description: 'Check the types in Svelte components with runes check. It finds what svelte-check finds, and takes seconds where that takes minutes.' },
			{ slug: 'linting', title: 'Linting', description: 'Find problems in Svelte components with runes lint. It has the rules of eslint-plugin-svelte, and takes under a second where ESLint takes most of a minute.' },
			{ slug: 'formatting', title: 'Formatting', description: 'Format Svelte components like Prettier with runes format. It reads the settings you have, and is 50 to 100 times as fast.' },
			{ slug: 'editors', title: 'Editors', description: 'Type errors, completions, definitions and renames in Svelte components as you type, also with Blood. For VS Code, Neovim and other editors.' },
			{ slug: 'api', title: 'API', description: 'The functions of the blood-runes package. They match svelte/compiler, take the same options, and work in Node and in browsers.' }
		]
	},
	{
		title: 'Evaluating it',
		pages: [
			{ slug: 'questions', title: 'Questions', description: 'Will it make your build faster? Does it work for real apps and libraries? How does it compare with the Rust ports? Answers here.' },
			{ slug: 'benchmarks', title: 'Benchmarks', description: "Blood Runes and Svelte's compiler timed on 1,213 published components and on a whole Vite build, with steps to repeat it." },
			{ slug: 'checks', title: 'How it is tested', description: "How we compare Blood Runes with Svelte's own compiler: code, source maps, CSS, warnings, errors and Svelte's own tests." },
			{ slug: 'differences', title: 'Differences from Svelte', description: 'Blood Runes generates the same output as Svelte 5.63.0, byte for byte. This page lists the few exceptions and the reasons.' }
		]
	}
];
export const pages = groups.flatMap((group) => group.pages);

export const repository = 'https://github.com/aewing/blood-runes';

/** Where the site is. Shared links and search engines need whole addresses. */
export const address = 'https://runes.vibes.dev';
