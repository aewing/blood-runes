export interface Entry {
	id: number;
	title: string;
}
export function log(...values: unknown[]) {
	console.log(values);
}
export function keep(entry: Entry) {
	return entry.title;
}
export const total = 1;
export function mark(node: HTMLElement) {
	node.title = 'title';
}
