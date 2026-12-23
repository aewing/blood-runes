/** Which section of a page is being read: the last one whose heading has reached the upper part of the window. */
export class Current {
	id = $state('');

	/** @param {() => string[]} ids */
	constructor(ids) {
		$effect(() => {
			const headings = ids().map((id) => document.getElementById(id));
			const update = () => {
				const passed = headings.filter((heading) => heading && heading.getBoundingClientRect().top < innerHeight / 4);
				const at_end = scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
				this.id = (at_end ? headings.at(-1) : passed.at(-1))?.id ?? '';
			};
			update();
			addEventListener('scroll', update, { passive: true });
			addEventListener('resize', update);
			return () => {
				removeEventListener('scroll', update);
				removeEventListener('resize', update);
			};
		});
	}
}
