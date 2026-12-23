import { SvelteMap } from 'svelte/reactivity';

export type Item = { name: string; price: number };

export class Cart {
	items = $state<Item[]>([]);
	#seen = new SvelteMap<string, number>();
	total = $derived(this.items.reduce((sum, { price }) => sum + price, 0));

	add(item: Item) {
		this.items.push(item);
		this.#seen.set(item.name, (this.#seen.get(item.name) ?? 0) + 1);
	}
	get kinds() {
		return this.#seen.size;
	}
}

export const cart = new Cart();
