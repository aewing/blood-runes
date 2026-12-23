/** Makes the buttons next to code copy it. The code is HTML from Markdown, so one listener serves them all. */
export function copy_buttons(/** @type {HTMLElement} */ node) {
	const click = async (/** @type {MouseEvent} */ event) => {
		const button = /** @type {Element} */ (event.target).closest('button.copy');
		const code = button?.previousElementSibling?.textContent;
		if (!button || !code) return;
		let text = 'Copied';
		try {
			await navigator.clipboard.writeText(code);
		} catch {
			text = 'Not allowed';
		}
		button.textContent = text;
		setTimeout(() => (button.textContent = 'Copy'), 2000);
	};
	node.addEventListener('click', click);
	return () => node.removeEventListener('click', click);
}
