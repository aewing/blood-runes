/** The fonts that every page starts with. Without this, the text moves when they arrive. */
const fonts = /openmono-(kinky-400|brand-700|cond-500)/;

/** The styles of the editor are large, and its code brings them along when someone uses it. */
const editor = /<link href="[^"]*\/monaco\.[^"]+\.css" rel="stylesheet">/;

export const handle = ({ event, resolve }) =>
	resolve(event, {
		preload: ({ type, path }) => type === 'js' || type === 'css' || (type === 'font' && fonts.test(path) && path.endsWith('.woff2')),
		transformPageChunk: ({ html }) => html.replace(editor, '')
	});
