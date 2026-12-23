<script>
	/** 75 by 43 dots are 3,225, one for each package. The larger ones make a zero. The pointer moves them. */
	const [ACROSS, DOWN] = [75, 43];

	function dots(/** @type {HTMLCanvasElement} */ canvas) {
		const context = canvas.getContext('2d');
		if (!context) return;
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let [frame, seen, x, y, near, to] = [0, false, 0, 0, 0, 0];
		let step = 0;
		const draw = (/** @type {number} */ now) => {
			context.clearRect(0, 0, canvas.width, canvas.height);
			near += (to - near) * 0.1;
			for (let row = 0; row < DOWN; row++) {
				for (let column = 0; column < ACROSS; column++) {
					// how far it is from the middle of the line that draws the zero
					const [dx, dy] = [(column - 37) / 13.5, (row - 21) / 17];
					const ring = Math.abs(Math.hypot(dx, dy) - 0.8) * 13;
					const zero = Math.max(0, Math.min(1, 1.5 - ring / 2.7));
					const wave = still ? 0.5 : 0.5 + 0.5 * Math.sin(column * 0.23 - row * 0.12 - now / 900);
					const pull = near * Math.exp(-((column - x) ** 2 + (row - y) ** 2) / 22);
					const size = step * Math.min(0.5, 0.1 + 0.05 * wave + zero * (0.27 + 0.06 * wave) + 0.26 * pull);
					const light = Math.round(92 + 40 * wave + 120 * Math.max(zero, pull));
					context.fillStyle = `rgb(${light} ${light - 3} ${light - 9})`;
					context.beginPath();
					context.arc((column + 0.5) * step, (row + 0.5) * step, size, 0, 7);
					context.fill();
				}
			}
			if (seen && !still) frame = requestAnimationFrame(draw);
		};
		const size = new ResizeObserver(() => {
			const width = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio));
			step = width / ACROSS;
			canvas.width = width;
			canvas.height = Math.round(step * DOWN);
			if (still || !seen) draw(0);
		});
		size.observe(canvas);
		const watch = new IntersectionObserver(([entry]) => {
			seen = entry.isIntersecting;
			cancelAnimationFrame(frame);
			if (seen && !still) frame = requestAnimationFrame(draw);
		});
		watch.observe(canvas);
		canvas.onpointermove = (event) => {
			to = 1;
			x = (event.offsetX / canvas.clientWidth) * ACROSS - 0.5;
			y = (event.offsetY / canvas.clientHeight) * DOWN - 0.5;
		};
		canvas.onpointerleave = () => (to = 0);
		return () => {
			size.disconnect();
			watch.disconnect();
			cancelAnimationFrame(frame);
		};
	}
</script>

<canvas aria-hidden="true" style:aspect-ratio="{ACROSS} / {DOWN}" {@attach dots}></canvas>

<style>
	canvas {
		display: block;
		width: 100%;
	}
</style>
