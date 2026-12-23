const all = (globalThis.logged ??= []);
export const log = (...values) => void all.push(values.join(' '));
