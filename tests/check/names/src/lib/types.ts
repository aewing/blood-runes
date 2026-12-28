import type { Snippet } from 'svelte';
import type { Entry } from './tools';
export interface CardProps {
	title: string;
	value?: number;
	entry?: Entry;
	footer?: Snippet<[string]>;
	children?: Snippet;
}
