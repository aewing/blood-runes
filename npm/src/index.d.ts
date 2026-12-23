export * from 'svelte/compiler';

/** Compiles a component in runes mode. */
export function compile(
	source: string,
	options: import('svelte/compiler').CompileOptions
): import('svelte/compiler').CompileResult;

export interface CompilerSettings {
	/** Let Svelte's own compiler take components that need legacy mode, and those that this one fails on. */
	fallback?: boolean;
	/** Called for each file that Svelte compiled. The default prints a line. */
	onfallback?: (filename: string | undefined, reason: string) => void;
}

/** A compiler with the exports of `svelte/compiler`, for the `compiler` option of `vite-plugin-svelte`. */
export function createCompiler(settings?: CompilerSettings): typeof import('svelte/compiler');

/** Thrown when the compiler stops on a bug of its own, rather than on a mistake in the component. */
export class InternalError extends Error {}
