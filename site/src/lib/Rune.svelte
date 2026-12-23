<script>
	import still from './rune.png';
	import { SIZE, stone } from './rune.js';

	/** Turns the stone while it can be seen. Before that, and without WebGL, a picture of it is there. */
	function turning(/** @type {HTMLCanvasElement} */ canvas) {
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const draw = stone(canvas);
		if (!draw) return;
		let [frame, seen, last, time] = [0, false, 0, 0];
		// where the pointer pulls it, and how far it has got
		let [x, y, to_x, to_y] = [0, 0, 0, 0];
		const next = (/** @type {number} */ now) => {
			frame = requestAnimationFrame(next);
			if (now - last < 30) return;
			time += Math.min(now - last, 60) / 1000;
			last = now;
			x += (to_x - x) * 0.08;
			y += (to_y - y) * 0.08;
			draw(time, -0.32 * Math.cos(time * 0.45) + x, 0.1 + 0.06 * Math.sin(time * 0.6) + y);
			canvas.classList.add('there');
		};
		const pull = (/** @type {PointerEvent} */ event) => {
			const box = canvas.getBoundingClientRect();
			to_x = Math.max(-0.5, Math.min(0.5, ((event.clientX - box.x - box.width / 2) / innerWidth) * 0.8));
			to_y = Math.max(-0.35, Math.min(0.35, ((event.clientY - box.y - box.height / 2) / innerHeight) * 0.5));
		};
		const watch = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting === seen) return;
			seen = entry.isIntersecting;
			cancelAnimationFrame(frame);
			if (seen) frame = requestAnimationFrame(next);
		});
		watch.observe(canvas);
		addEventListener('pointermove', pull, { passive: true });
		return () => {
			watch.disconnect();
			cancelAnimationFrame(frame);
			removeEventListener('pointermove', pull);
		};
	}
</script>

<div aria-hidden="true">
	<img src={still} alt="" width={SIZE} height={SIZE} />
	<canvas {@attach turning}></canvas>
</div>

<style>
	div {
		position: relative;
		aspect-ratio: 1;
	}

	img,
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}

	canvas {
		visibility: hidden;
	}

	canvas:global(.there) {
		visibility: visible;
	}

	/* one of them at a time, because both are see-through */
	div:has(:global(.there)) img {
		visibility: hidden;
	}
</style>
