/** The fonts that every page starts with. Without this, the text moves when they arrive. */
const fonts = /(grenze-latin-600|source-sans-3-latin-wght|source-code-pro-latin-wght)-normal/;

export const handle = ({ event, resolve }) =>
	resolve(event, { preload: ({ type, path }) => type === 'js' || type === 'css' || (type === 'font' && fonts.test(path) && path.endsWith('.woff2')) });
