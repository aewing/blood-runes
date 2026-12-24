export interface Shape {
	name: string;
	size: { width: number; height: number };
}

export const shape: Shape = { name: 'square', size: { width: 1, height: '1' } };

export function area(of: Shape): number {
	return of.size.width * of.size.depth;
}
