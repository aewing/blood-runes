/**
 * The programs of the components that were compiled, for the Vite plugin. The compiler and the plugin can
 * come from two copies of this package, so they meet in a global place.
 * @type {{ list: Map<string, import('./programs.js').Unit>, has_plugin: boolean }}
 */
export const units = (globalThis[Symbol.for('blood-runes.units')] ??= { list: new Map(), has_plugin: false });
