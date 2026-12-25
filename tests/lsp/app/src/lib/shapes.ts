import { writable } from 'svelte/store';

/** A flat thing with a name. */
export interface Shape {
	name: string;
	size: number;
}

/** Makes a shape. */
export function make(name: string, size = 1): Shape {
	return { name, size };
}

export const total = writable(0);

export function outline(node: HTMLElement, width: number): { destroy(): void } {
	node.style.borderWidth = `${width}px`;
	return { destroy() {} };
}
