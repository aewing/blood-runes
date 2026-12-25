export interface BloodOptions {
	/** The path of the `blood` program. Without it, it is looked for on the PATH and in `~/.blood/bin`. */
	blood?: string;
	/** `'s'` by default. `'z'` is a little smaller, and slower in some loops. */
	optimize?: 'z' | 's' | '1' | '2' | '3';
	/** When Vite builds an app, all components share one copy of Blood's library. With `false` each has its own. */
	share?: boolean;
}

/** What Vite takes as a plugin. */
export interface BloodPlugin {
	name: string;
	enforce: 'pre';
}

/**
 * Builds the programs of components with `<script lang="blood">`. It goes next to the Svelte plugin, which
 * has to use the compiler of this package. Experimental.
 */
export function blood(options?: BloodOptions): BloodPlugin;
