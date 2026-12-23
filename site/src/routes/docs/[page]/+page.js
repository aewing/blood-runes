// Only the page that shows an example loads it, with its program.
const examples = import.meta.glob('../../../../../docs/examples/*.svelte');

export async function load({ data }) {
	const names = data.parts.flatMap(({ example }) => example ?? []);
	const loaded = await Promise.all(names.map((name) => examples[`../../../../../docs/examples/${name}.svelte`]()));
	return { ...data, examples: Object.fromEntries(names.map((name, i) => [name, loaded[i].default])) };
}
