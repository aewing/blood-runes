// The same component in JavaScript and in Blood, and what each of them has to do. `node bench.js` records these,
// and the site runs them in the browser of whoever reads docs/blood-components.md.
import { flushSync, mount, unmount } from 'svelte';

/** Mounts a component and returns it with a way to look into it. */
function open(component, target, props) {
	const app = mount(component, { target, props });
	flushSync();
	return { find: (selector) => target.querySelector(selector), stop: () => unmount(app) };
}

const type = (input, value) => {
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
};

const click = (button) => {
	button.click();
	flushSync();
};

const WORDS = ['mundrakote', 'mundrakot', 'mundrakoti', 'mundrakotiz', 'mundrakotize', 'mundrakotiz'];

const orders = (first) =>
	Array.from({ length: 10_000 }, (_, i) => ({ id: first + i, customer: `Customer ${i % 500}`, amount: ((first + i) * 7919) % 10_000, paid: i % 3 > 0 }));

/** `start` returns the step that is measured. The step gets a number that goes up. */
export const matches = {
	numbers: {
		plain: () => import('./plain/Numbers.svelte'),
		blood: () => import('../../../docs/examples/Numbers.svelte'),
		start(component, target) {
			const { find, stop } = open(component, target);
			return { step: (i) => type(find('input'), 200_000 - (i % 2) * 1000), stop };
		}
	},
	search: {
		plain: () => import('./plain/Search.svelte'),
		blood: () => import('./blood/Search.svelte'),
		start(component, target) {
			const { find, stop } = open(component, target);
			return { step: (i) => type(find('input'), WORDS[i % WORDS.length]), stop };
		}
	},
	route: {
		plain: () => import('./plain/Route.svelte'),
		blood: () => import('./blood/Route.svelte'),
		start(component, target) {
			const { find, stop } = open(component, target);
			return { step: () => click(find('button')), stop };
		}
	},
	rows: {
		plain: () => import('./plain/RowsRaw.svelte'),
		blood: () => import('./blood/Rows.svelte'),
		start(component, target) {
			const { find, stop } = open(component, target);
			return { step: () => click(find('.create')), stop };
		}
	},
	switches: {
		plain: () => import('./plain/Switch.svelte'),
		blood: () => import('./blood/Switch.svelte'),
		start(component, target) {
			let apps = [];
			const stop = () => apps.forEach((app) => unmount(app));
			const step = () => {
				stop();
				apps = Array.from({ length: 500 }, (_, i) => mount(component, { target, props: { label: `Switch ${i + 1}` } }));
				flushSync();
			};
			return { step, stop };
		}
	},
	orders: {
		plain: () => import('./plain/Orders.svelte'),
		blood: () => import('./blood/Orders.svelte'),
		start(component, target) {
			const lists = [orders(1), orders(2)];
			let list = $state.raw(lists[0]);
			const { stop } = open(component, target, {
				get orders() {
					return list;
				}
			});
			const step = (i) => {
				list = lists[(i + 1) % 2];
				flushSync();
			};
			return { step, stop };
		}
	}
};

/** Clocks in browsers are coarse, up to a millisecond, so a sample repeats the step until it took this long. */
const LEAST = 12;
const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));

/**
 * Lets both take turns, and yields the milliseconds for a step after each turn. The page can draw in between.
 * @param {keyof typeof matches} name
 * @param {{ plain: HTMLElement, blood: HTMLElement }} targets
 */
export async function* duel(name, targets, rounds = 12) {
	const match = matches[name];
	const loaded = await Promise.all([match.plain(), match.blood()]);
	const sides = ['plain', 'blood'].map((side, i) => ({ side, i: 0, repeat: 1, ...match.start(loaded[i].default, targets[side]) }));
	const sample = (side) => {
		const start = performance.now();
		for (let k = 0; k < side.repeat; k++) side.step(side.i++);
		return performance.now() - start;
	};
	try {
		for (const side of sides) {
			// also gives the browser the time to optimize the code
			for (let warm = 0; warm < 3; warm++) {
				await frame();
				while (sample(side) < LEAST && side.repeat < 4096) side.repeat *= 2;
			}
		}
		for (let round = 0; round < rounds; round++) {
			const times = {};
			for (const side of round % 2 ? sides.toReversed() : sides) {
				await frame();
				times[side.side] = sample(side) / side.repeat;
			}
			yield /** @type {{ plain: number, blood: number }} */ (times);
		}
	} finally {
		for (const side of sides) side.stop();
	}
}

export const median = (/** @type {number[]} */ list) => list.toSorted((a, b) => a - b)[list.length >> 1];
