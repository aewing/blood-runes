export interface BloodOptions {
	/** The path of the `blood` program. Without it, it is looked for on the PATH and in `~/.blood/bin`. */
	blood?: string;
	/** `'z'` for a small result, which is the default, up to `'3'` for a fast one. */
	optimize?: 'z' | 's' | '1' | '2' | '3';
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
