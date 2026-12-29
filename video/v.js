import { stone, SIZE } from './rune.js';
const Q = new URLSearchParams(location.search), kind = Q.get('v');
const [W, H] = kind === 'race' ? [1080, 1080] : [1920, 1080];
const stage = document.getElementById('stage'); stage.style.width = W + 'px'; stage.style.height = H + 'px';
const D = window.DATA, B = 60 / 128, BAR = 4 * B;
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), k = (t, a, d) => cl((t - a) / d);
const out = (x) => 1 - (1 - x) ** 4, back = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2, inn = (x) => x ** 3;
const el = (p, html = '', css = '', cls = '') => { const e = document.createElement('div'); e.innerHTML = html; e.style.cssText = css; e.className = cls; p.append(e); return e; };
const canvas = (p, w, h, css) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.className = 'pix'; c.style.cssText = css; p.append(c); return c; };
const show = (e, on) => (e.style.visibility = on ? '' : 'hidden');
const slam = (e, x, s = 1.7) => { e.style.opacity = x > 0 ? 1 : 0; e.style.transform = `scale(${x > 0 ? 1 + (s - 1) * (1 - out(x)) : 1})`; };
const rise = (e, x, y = 40) => { e.style.opacity = cl(x * 1.6); e.style.transform = `translateY(${(1 - out(x)) * y}px)`; };
const typed = (text, x) => text.slice(0, Math.floor(cl(x) * text.length + 1e-6));
const cursor = (t) => (t % (2 * B) < B ? '<span class="r">█</span>' : '');
const bayer = (x, y) => { let v = 0, w = .25; for (let i = 0; i < 3; i++) { const a = x & 1, b = y & 1; v += w * (a === b ? (a ? 1 : 0) : a ? 2 : 3); w *= .25; x >>= 1; y >>= 1; } return v + .0078; };
const scenes = []; const scene = (from, to, make) => { const root = el(stage, '', '', 's'); scenes.push({ from, to, root, draw: make(root) }); };
const cuts = [];
const sq = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
const rune = (p, css) => { const c = canvas(p, SIZE, SIZE, css); return stone(c); };
/** Text line by line, with the mark-up closed on each line. */
const lines = (html) => html.split('\n');

if (kind === 'product') {
	// 1. the wait
	scene(0, 3 * BAR, (p) => {
		const line = el(p, '', 'left:120px;top:110px;font-size:44px', 'n');
		const big = el(p, '', 'left:112px;top:330px;font-size:430px', 'c');
		const sub = el(p, '', 'left:124px;top:800px;font-size:44px', 'd n');
		const lapse = el(p, '<span class="stamp">time-lapse</span>', 'right:120px;top:110px;font-size:36px', 'n'), bar = el(p, '', 'left:0;bottom:0;height:64px', 'hatch');
		return (t) => {
			show(lapse, t > .95 && t < 4.55);
			line.innerHTML = `<span class="d">$</span> ${typed('npx svelte-check', k(t, .1, .7))}${t < 5.1 ? cursor(t) : ''}`;
			const x = k(t, .95, 3.6), v = 168 * (x < .15 ? x * .12 : .018 + (.982) * inn((x - .15) / .85) ** .8);
			big.innerHTML = t < .95 ? '' : `${v.toFixed(x < 1 ? 1 : 0)}<span class="d" style="font-size:190px"> s</span>`;
			bar.style.width = t < .95 ? 0 : v / 168 * 1920 + 'px'; big.style.color = x === 1 ? '#f2f0ec' : '#c9c6c0';
			sub.innerHTML = t < 1.4 ? '' : t < 2.7 ? 'one app. 2,239 components.' : t < 4.6 ? 'still checking.' + '.'.repeat(Math.floor(t * 4) % 3) : 'every single time.';
			show(p, t < 3 * BAR - B * 1.0);
		};
	});
	// 2. the drop
	scene(3 * BAR, 5 * BAR, (p) => {
		const line = el(p, '<span class="d">$</span> npx <span class="r">runes</span> check', 'left:120px;top:110px;font-size:44px', 'n');
		const big = el(p, '3.6<span style="font-size:250px"> s</span>', 'left:104px;top:270px;font-size:560px;transform-origin:20% 60%', 'c r');
		const sub = el(p, 'same app. same machine.', 'left:124px;top:880px;font-size:44px', 'n');
		const x47 = el(p, '47×', 'left:104px;top:190px;font-size:640px;transform-origin:20% 60%', 'c r');
		const fast = el(p, 'faster than svelte-check', 'left:124px;top:850px;font-size:64px', 'n');
		el(p, '', 'left:0;bottom:0;height:64px;width:41px', 'print');
		const note = el(p, 'Windmill, 2,239 components, median on 4 threads, with tsrs', 'left:124px;top:975px;font-size:26px', 'd n');
		return (t) => { const two = t >= BAR; slam(big, two ? 0 : k(t, 0, .35), 2.4); slam(x47, two ? k(t, BAR, .35) : 0, 1.8); show(line, !two); show(sub, !two && t > B); show(fast, t > BAR + B); };
	});
	// 3. the stone
	scene(5 * BAR, 7 * BAR, (p) => {
		const draw = rune(p, 'left:80px;top:60px;width:960px;height:960px');
		const logo = el(p, D.logo, 'left:0;top:0;width:1px;height:1px;overflow:hidden');
		const a = el(p, 'Blood', 'left:1000px;top:270px;font-size:215px', 'c r'), b = el(p, 'Runes', 'left:1000px;top:470px;font-size:215px', 'c');
		const s = ['the Svelte 5 compiler,', 'type checker and', 'language server.', '<span class="stamp">rebuilt in Blood.</span>'].map((x, i) => el(p, x, `left:1006px;top:${715 + i * 62}px;font-size:42px`, 'n'));
		return (t) => { draw(t + 6, -.75 + .5 * out(k(t, 0, 1.6)) + t * .06, .12); slam(a, k(t, 0, .3)); slam(b, k(t, B, .3)); s.forEach((e, i) => rise(e, k(t, B * (2 + i * .75), .35))); };
	});
	// 4. compile, in real time
	scene(7 * BAR, 9.5 * BAR, (p) => {
		const [us, them] = [D.client.runes / 1000, D.client.svelte / 1000], from = .45;
		el(p, 'stupidly fast', 'left:120px;top:100px;font-size:150px', 'c');
		el(p, `compiling ${sq(D.client.files)} components, in <span class="stamp">real time</span>`, 'left:124px;top:290px;font-size:40px', 'n');
		const row = (y, name, cls, time) => { el(p, name, `left:124px;top:${y}px;font-size:40px`, 'n'); const bar = el(p, '', `left:124px;top:${y + 72}px;height:110px;width:0`, cls); const num = el(p, '', `left:0;top:${y + 76}px;font-size:100px`, 'c'); return (t) => { const v = cl(t - from, 0, time); bar.style.width = v / them * 1290 + 'px'; num.style.left = 150 + v / them * 1290 + 'px'; num.textContent = v.toFixed(1) + ' s'; num.style.color = v === time ? '#f2f0ec' : '#a5a29c'; }; };
		const a = row(420, '<span class="r">Blood Runes</span>', 'print', us), b = row(680, 'Svelte’s compiler', 'hatch', them);
		const done = el(p, 'done.', 'left:0;top:496px;font-size:100px', 'c r'); done.style.left = 150 + us / them * 1290 + 330 + 'px';
		el(p, 'median of 9 runs, both in Node', 'left:124px;top:975px;font-size:26px', 'd n');
		return (t) => { a(t); b(t); slam(done, k(t, from + us, .25)); };
	});
	// 5. the same bytes
	scene(9.5 * BAR, 11.5 * BAR, (p) => {
		const all = lines(D.out), make = (x, name) => { el(p, name, `left:${x}px;top:230px;font-size:34px`, 'n'); const box = el(p, '', `left:${x}px;top:290px;width:820px;height:660px;overflow:hidden`, 'box'); const inner = el(box, [...all, ...all].join('\n'), 'position:absolute;left:28px;top:20px;font-size:23px', 'code'); return inner; };
		const title = el(p, 'byte for byte', 'left:120px;top:70px;font-size:130px', 'c');
		const a = make(120, 'Svelte'), b = make(980, '<span class="r">Blood Runes</span>');
		const eq = el(p, 'identical', 'left:560px;top:500px;font-size:170px;transform-origin:50% 50%', 'c'); eq.innerHTML = '<span class="stamp">identical</span>';
		return (t) => { slam(title, k(t, 0, .3), 1.3); const y = -(t * 330) + 'px'; a.style.top = b.style.top = y; slam(eq, k(t, BAR, .25), 2.2); };
	});
	scene(11.5 * BAR, 13.5 * BAR, (p) => {
		const c = canvas(p, 1050, 602, 'left:790px;top:220px;width:1050px;height:602px;image-rendering:auto'), g = c.getContext('2d');
		const n = el(p, '', 'left:112px;top:190px;font-size:170px', 'c');
		el(p, 'components compiled', 'left:124px;top:370px;font-size:42px', 'n');
		el(p, 'from 3,225 npm packages', 'left:124px;top:430px;font-size:42px', 'd n');
		const z = el(p, 'zero', 'left:112px;top:590px;font-size:190px', 'c r'), zz = el(p, 'differences', 'left:124px;top:790px;font-size:60px', 'n');
		return (t) => {
			n.textContent = sq(Math.round(191944 * out(k(t, 0, 1.7))));
			slam(z, k(t, BAR, .3), 2); show(zz, t > BAR + B);
			g.clearRect(0, 0, 1050, 602); const lit = k(t, 0, 1.5) * 3225, zero_in = out(k(t, BAR - B, .7));
			for (let r = 0; r < 43; r++) for (let q = 0; q < 75; q++) {
				if (((r * 75 + q) * 1187) % 3225 > lit) continue;
				const ring = Math.abs(Math.hypot((q - 37) / 13.5, (r - 21) / 17) - .8) * 13, zero = cl(1.5 - ring / 2.7) * zero_in, wave = .5 + .5 * Math.sin(q * .23 - r * .12 - t * 2.4);
				g.fillStyle = zero > .3 ? `rgb(255 ${66 + 60 * wave} ${88 + 60 * wave})` : `rgb(${92 + 40 * wave} ${89 + 40 * wave} ${83 + 40 * wave})`;
				g.beginPath(); g.arc((q + .5) * 14, (r + .5) * 14, 14 * Math.min(.5, .12 + .06 * wave + zero * .3), 0, 7); g.fill();
			}
		};
	});
	// 6. the editor, in real time
	scene(13.5 * BAR, 16 * BAR, (p) => {
		el(p, 'errors as you type', 'left:120px;top:70px;font-size:120px', 'c');
		const CH = 15, TIP = "Cannot find name 'totals'.<br>Did you mean 'total'?", key = .75, code = lines(D.cart), at = code.findIndex((l) => l.includes('Price') && l.includes('amount'));
		const make = (x, name, delay, cls) => {
			el(p, name, `left:${x}px;top:225px;font-size:34px`, 'n'); const box = el(p, '', `left:${x}px;top:285px;width:820px;height:540px;overflow:hidden`, 'box');
			const inner = el(box, '', 'position:absolute;left:28px;top:24px;font-size:25px;line-height:44px', 'code');
			const wave = el(box, '<svg width="110" height="12" style="display:block"><path d="M0 8' + Array.from({ length: 14 }, (_, i) => `l4 ${i % 2 ? 6 : -6}l4 ${i % 2 ? -6 : 6}`).join('') + '" fill="none" stroke="#ff4258" stroke-width="3"/></svg>', `position:absolute;left:${28 + 15 * CH}px;top:${24 + at * 44 + 34}px`);
			const tip = el(box, TIP, `position:absolute;left:28px;top:${24 + (at + 1) * 44 + 8}px;font-size:24px;line-height:34px;padding:8px 16px;border-left:5px solid #ff4258;background:#241013;color:#ffc9cf`, 'n');
						const num = el(p, '', `left:${x}px;top:845px;font-size:120px`, 'c ' + cls);
			return (t) => { const v = cl(t - key, 0, delay), now = t >= key; const last = code[at]; inner.innerHTML = [...code.slice(0, at), now ? last : last.replace('totals', 'total'), ...code.slice(at + 1)].join('\n');
				const done = v === delay && now; show(wave, done); show(tip, done); num.textContent = sq(Math.round(v * 1000)) + ' ms'; };
		};
		const a = make(120, '<span class="r">runes lsp</span>', .037, 'r'), b = make(980, 'svelte-language-server', 2.96, '');
		el(p, 'from the key to the error, in <span class="stamp">real time</span>. Immich, 412 components, medians, with tsrs', 'left:124px;top:985px;font-size:26px', 'd n');
		return (t) => { a(t); b(t); };
	});
	// 7. Blood in a component
	scene(16 * BAR, 18.5 * BAR, (p) => {
		const box = el(p, '', 'left:120px;top:90px;width:900px;height:900px;overflow:hidden', 'box'), code = lines(D.blood);
		const inner = el(box, '', 'position:absolute;left:28px;top:24px;font-size:22px;line-height:32px', 'code');
		const c = canvas(p, 760, 330, 'left:1080px;top:110px;width:760px;height:330px;image-rendering:auto'), g = c.getContext('2d');
		const a = el(p, 'write', 'left:1074px;top:490px;font-size:100px', 'c'), b = el(p, 'Blood in Svelte', 'left:1074px;top:590px;font-size:88px', 'c r');
		const x = el(p, '4.2×', 'left:1074px;top:725px;font-size:170px', 'c'), y = el(p, 'the speed of JavaScript,<br>sorting 200,000 numbers.<br><span class="d">experimental</span>', 'left:1080px;top:900px;font-size:36px;line-height:46px', 'n');
		// the numbers of docs/examples/Numbers.svelte, with one to six random ones for each
		const charts = [1, 2, 3, 4, 6, 8].map((rolls) => { let s = 2463534242 >>> 0; const bars = Array(40).fill(0); for (let i = 0; i < 60000; i++) { let sum = 0; for (let j = 0; j < rolls; j++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; sum += s / 4294967296; } bars[Math.floor(sum / rolls * 40)]++; } const m = Math.max(...bars); return bars.map((v) => v / m); });
		return (t) => {
			inner.innerHTML = code.slice(0, Math.ceil(k(t, 0, 1.5) * code.length)).join('\n');
			const f = cl(t / B / 1.5, 0, 4.999), i = Math.floor(f), m = out(cl((f - i) * 2)); g.clearRect(0, 0, 760, 330);
			for (let q = 0; q < 40; q++) { const v = charts[i][q] + (charts[i + 1][q] - charts[i][q]) * m; g.fillStyle = q % 2 ? '#ff4258' : '#e8304a'; g.fillRect(q * 19, 330 - v * 326, 15, v * 326); }
			rise(a, k(t, 0, .3)); rise(b, k(t, B, .3)); slam(x, k(t, BAR, .3), 2); show(y, t > BAR + B);
		};
	});
	// 8. the end
	scene(18.5 * BAR, 23 * BAR, (p) => {
		const draw = rune(p, 'left:660px;top:-20px;width:600px;height:600px');
		const logo = el(p, D.logo.replace('<svg ', '<svg width="0" height="0" '), 'display:none');
		const a = el(p, '<span class="r">Blood</span> Runes', 'left:0;width:1920px;text-align:center;top:560px;font-size:190px', 'c');
		const cmd = el(p, '', 'left:0;width:1920px;text-align:center;top:795px;font-size:44px', 'n');
		const url = el(p, '<span class="stamp">runes.vibes.dev</span>', 'left:0;width:1920px;text-align:center;top:900px;font-size:58px', 'n');
		return (t) => { draw(t + 20, -.35 + .32 * Math.sin(t * .5), .1); slam(a, k(t, 0, .35), 1.6); cmd.innerHTML = t < B * 2 ? '' : `<span class="d">$</span> ${typed('npm install -D blood-runes', k(t, B * 2, .8))}${cursor(t)}`; slam(url, k(t, BAR * 1.5, .3), 1.8); const f = k(t, 4.05 * BAR, .7); p.style.opacity = 1 - f; };
	});
	cuts.push(3 * BAR, 5 * BAR, 7 * BAR, 9.5 * BAR, 11.5 * BAR, 13.5 * BAR, 16 * BAR, 18.5 * BAR);
} else {
	// real time to 4.6 s of the clock, then 4 bars for the rest, then the end
	const go = 1.4, REAL = 4.6, a1 = go + REAL, a2 = a1 + 4 * BAR, clock = (t) => t < a1 ? cl(t - go, 0, REAL) : REAL + (168 - REAL) * cl((t - a1) / (a2 - a1));
	scene(0, a2 + BAR * .5, (p) => {
		el(p, 'type-checking a Svelte app<br>with <span class="r">2,239 components</span>', 'left:60px;top:52px;font-size:50px;line-height:66px', 'n');
		const mode = el(p, '', 'left:60px;top:968px;font-size:42px', 'n');
		const pane = (y, cmd, time, cls, num_cls) => {
			const box = el(p, '', `left:60px;top:${y}px;width:960px;height:345px;overflow:hidden`, 'box'), line = el(box, '', 'position:absolute;left:34px;top:22px;font-size:38px', 'n');
			const num = el(box, '', 'position:absolute;left:30px;top:92px;font-size:168px', 'c ' + num_cls), done = el(box, '<span class="stamp">done</span>', 'position:absolute;right:36px;top:125px;font-size:90px', 'c');
			const bar = el(box, '', 'position:absolute;left:0;bottom:0;height:52px', cls);
			return (t) => { const v = Math.min(clock(t), time), end = v >= time && t > go; line.innerHTML = `<span class="d">$</span> ${typed(cmd, k(t, .2, .8))}${end ? '' : cursor(t)}`; num.textContent = (time > 100 && v >= 100 ? v.toFixed(0) : v.toFixed(1)) + ' s'; bar.style.width = v / 168 * 960 + 'px'; const at = time < a1 ? go + time : a2; slam(done, end ? k(t, at, .25) : 0, 2.2); };
		};
		const a = pane(222, 'npx runes check', 3.6, 'print', 'r'), b = pane(592, 'npx svelte-check', 168, 'hatch', '');
		return (t) => { a(t); b(t); const speed = Math.round((168 - REAL) / (4 * BAR)); mode.innerHTML = t < a1 ? '<span class="stamp">real time</span>' : t < a2 ? `<span class="stamp">time-lapse, ${speed}×</span>` : ''; };
	});
	scene(a2 + BAR * .5, a2 + 5 * BAR, (p) => {
		const draw = rune(p, 'left:640px;top:50px;width:430px;height:430px');
		const x = el(p, '47×', 'left:48px;top:120px;font-size:300px', 'c r'), f = el(p, 'faster', 'left:56px;top:470px;font-size:150px', 'c');
		const s = [el(p, 'Blood Runes: the Svelte 5 compiler,<br>type checker and language server,<br>rebuilt in Blood.', 'left:60px;top:660px;font-size:38px;line-height:56px', 'n'), el(p, '<span class="stamp">runes.vibes.dev</span>', 'left:60px;top:860px;font-size:58px', 'n'), el(p, 'Windmill, medians on 4 threads. runes ran with tsrs, a Rust port of TypeScript 7.', 'left:60px;top:1000px;font-size:20px', 'd n')];
		return (t) => { draw(t + 9, -.4 + .3 * Math.sin(t * .6), .1); slam(x, k(t, 0, .35), 2.2); slam(f, k(t, B, .3), 1.6); rise(s[0], k(t, B * 2, .4)); slam(s[1], k(t, B * 4, .3), 1.6); show(s[2], t > B * 2); };
	});
	cuts.push(a2 + BAR * .5);
	window.MARKS = { go, win: go + 3.6, a1, a2, end: a2 + BAR * .5, stop: a2 + 5 * BAR };
}
el(stage).id = 'grain';
// a cut eats the picture in the dots of the stone
const cell = 20, wipe = canvas(stage, W / cell, H / cell, ''), wg = wipe.getContext('2d'); wipe.id = 'wipe';
window.LENGTH = Math.max(...scenes.map((s) => s.to));
window.frame = (t) => {
	for (const s of scenes) { const on = t >= s.from && t < s.to; s.root.style.display = on ? '' : 'none'; if (on) s.draw(t - s.from); }
	wg.clearRect(0, 0, wipe.width, wipe.height);
	for (const c of cuts) { const a = t < c ? k(t, c - .13, .13) : 1 - k(t, c, .22); if (t < c - .13 || t > c + .22) continue; wg.fillStyle = '#e8304a'; for (let y = 0; y < wipe.height; y++) for (let x = 0; x < wipe.width; x++) if (bayer(x, y) < a * a * 1.02) wg.fillRect(x, y, 1, 1); }
	const hit = cuts.filter((c) => t >= c).at(-1), shake = hit === undefined ? 0 : Math.exp(-(t - hit) * 9);
	const music = kind === 'product' && t > 3 * BAR && t < 22 * BAR ? Math.exp(-(t % B) * 14) * .006 : 0;
	for (const s of scenes) s.root.style.transform = `translate(${Math.sin(t * 91) * 14 * shake}px,${Math.cos(t * 77) * 10 * shake}px) scale(${1 + music + .03 * shake})`;
};
await Promise.all([...['400 20px Open', '700 20px Open', '500 20px Cond']].map((f) => document.fonts.load(f)));
window.frame(0); window.READY = true;
