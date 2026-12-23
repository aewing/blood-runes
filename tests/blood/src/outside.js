export const calls = (globalThis.calls ??= []);
export const save = (...values) => void calls.push(['save', ...values]);
export const count = (value) => void calls.push(['count', value]);
export const tip = (node, text) => {
	node.title = text;
	return { update: (text) => (node.title = text) };
};
