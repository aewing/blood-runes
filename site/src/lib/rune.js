/**
 * Draws the rune stone: a cut stone with a drop carved into it, in dots of three colours. It is small, and the page
 * shows it with large pixels, so it is cheap to draw. The stone has flat faces only, so a ray needs no steps to find it.
 */
export const SIZE = 240;

const vertex = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }';

const fragment = `
precision highp float;
uniform float time;
uniform vec2 turn;
const float FACE = 0.40;
const float DEPTH = 0.13;

float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
	vec3 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
		mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
		f.z);
}

/** The order in which the dots of a square of 8 by 8 come on. */
float bayer(vec2 p) {
	float v = 0.0, w = 0.25;
	for (int i = 0; i < 3; i++) {
		vec2 b = mod(floor(p), 2.0);
		v += w * (b.x == b.y ? (b.x > 0.5 ? 1.0 : 0.0) : (b.x > 0.5 ? 2.0 : 3.0));
		w *= 0.25;
		p *= 0.5;
	}
	return v + 0.0078;
}

float edge(inout float s, vec2 p, vec2 a, vec2 b) {
	vec2 e = b - a, w = p - a;
	vec2 d = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
	bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
	if (all(c) || !(c.x || c.y || c.z)) s = -s;
	return dot(d, d);
}
/** How far it is to the drop, which has the corners of the one in the logo. */
float drop(vec2 p) {
	p /= 0.98;
	float s = 1.0;
	float d = 9.0;
	d = min(d, edge(s, p, vec2(0.20, 0.57), vec2(0.167, 0.15)));
	d = min(d, edge(s, p, vec2(0.167, 0.15), vec2(0.35, -0.083)));
	d = min(d, edge(s, p, vec2(0.35, -0.083), vec2(0.317, -0.35)));
	d = min(d, edge(s, p, vec2(0.317, -0.35), vec2(0.133, -0.483)));
	d = min(d, edge(s, p, vec2(0.133, -0.483), vec2(-0.05, -0.467)));
	d = min(d, edge(s, p, vec2(-0.05, -0.467), vec2(-0.233, -0.40)));
	d = min(d, edge(s, p, vec2(-0.233, -0.40), vec2(-0.333, -0.233)));
	d = min(d, edge(s, p, vec2(-0.333, -0.233), vec2(-0.317, -0.033)));
	d = min(d, edge(s, p, vec2(-0.317, -0.033), vec2(-0.167, 0.167)));
	d = min(d, edge(s, p, vec2(-0.167, 0.167), vec2(0.20, 0.57)));
	return s * sqrt(d);
}

void face(vec4 plane, vec3 o, vec3 r, inout float near, inout float far, inout vec3 normal) {
	float along = dot(r, plane.xyz), t = (plane.w - dot(o, plane.xyz)) / along;
	if (along < 0.0) { if (t > near) { near = t; normal = plane.xyz; } }
	else far = min(far, t);
}

void main() {
	vec2 uv = (gl_FragCoord.xy / ${SIZE}.0 - 0.5) * 2.9;
	float order = bayer(gl_FragCoord.xy);
	float cy = cos(turn.x), sy = sin(turn.x), cx = cos(turn.y), sx = sin(turn.y);
	mat3 m = mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy) * mat3(1, 0, 0, 0, cx, sx, 0, -sx, cx);
	vec3 o = m * vec3(0, 0, 5.2), r = m * normalize(vec3(uv, -5.2));

	float near = -99.0, far = 99.0;
	vec3 n = vec3(0);
	face(vec4(0, 0, 1, FACE), o, r, near, far, n);
	face(vec4(0, 0, -1, FACE), o, r, near, far, n);
	for (int i = 0; i < 9; i++) {
		float f = float(i), a = f * 0.698 + 0.42 * hash(f + 3.0);
		vec2 out_ = vec2(cos(a), sin(a));
		face(vec4(normalize(vec3(out_, 0.75 + 0.5 * hash(f + 11.0))), 0.87 + 0.07 * hash(f + 21.0)), o, r, near, far, n);
		face(vec4(out_, 0.0, 1.06 + 0.09 * hash(f + 31.0)), o, r, near, far, n);
		face(vec4(normalize(vec3(out_, -0.9)), 0.88), o, r, near, far, n);
	}

	vec3 light = m * normalize(vec3(-0.55, 0.75, 0.55));
	float grey = 0.0;
	float beat = 0.86 + 0.14 * sin(time * 2.1);
	float red = max(0.0, 0.42 * exp(-dot(uv, uv) * 1.1) - 0.045) * beat;
	bool stone = near < far;
	if (stone) {
		vec3 p = o + r * near;
		float rough = noise(p * 7.0) * 0.6 + noise(p * 19.0) * 0.4;
		float lit = max(0.0, dot(n, light));
		grey = 0.02 + 0.95 * pow(lit, 1.7) * (0.55 + 0.75 * rough);
		// worn edges catch the light
		grey += 0.25 * smoothstep(0.62, 0.9, rough) * lit;
		red = 0.0;
		if (n.z > 0.99) {
			float d = drop(p.xy);
			red = 0.75 * exp(-max(d, 0.0) * 9.0) * beat;
			grey *= smoothstep(0.0, 0.03, d);
			if (d < 0.0) {
				vec3 q = p + r * (DEPTH / -r.z);
				float e = drop(q.xy);
				grey = 0.0;
				// the floor glows, the walls catch it
				red = e < 0.0 ? 0.62 + 0.55 * smoothstep(0.25, -0.3, q.y + 0.25 * noise(vec3(q.xy * 5.0, time * 0.5))) * beat : 0.30;
			}
		} else if (n.z > 0.1) red = 0.10 * exp(-max(length(p.xy) - 0.75, 0.0) * 5.0);
	}
	// sparks that rise from the drop
	for (int i = 0; i < 22; i++) {
		float f = float(i), age = fract(time * (0.05 + 0.07 * hash(f)) + hash(f + 50.0));
		vec2 at = vec2((hash(f + 60.0) - 0.5) * 1.1 + 0.14 * sin(time * 0.7 + f) * age, -0.35 + 1.8 * age);
		vec2 away = abs(uv - at);
		if (max(away.x, away.y) < 0.013 + 0.012 * hash(f + 70.0) * (1.0 - age) && hash(f + 80.0) > age * 0.8) red = 2.0;
	}
	vec3 colour = vec3(0.039);
	float cover = stone ? 1.0 : 0.0;
	if (grey > order) { colour = vec3(0.925, 0.91, 0.88); cover = 1.0; }
	if (red > order) { colour = vec3(0.91, 0.16, 0.26); cover = 1.0; }
	gl_FragColor = vec4(colour * cover, cover);
}`;

/** @returns {undefined | ((time: number, x: number, y: number) => void)} */
export function stone(/** @type {HTMLCanvasElement} */ canvas) {
	canvas.width = canvas.height = SIZE;
	const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
	if (!gl) return;
	const program = gl.createProgram();
	for (const [type, source] of /** @type {const} */ ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]])) {
		const shader = gl.createShader(type);
		if (!shader) return;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
	gl.useProgram(program);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.bindAttribLocation(program, 0, 'at');
	gl.vertexAttribPointer(gl.getAttribLocation(program, 'at'), 2, gl.FLOAT, false, 0, 0);
	const [time_at, turn_at] = ['time', 'turn'].map((name) => gl.getUniformLocation(program, name));
	return (time, x, y) => {
		gl.uniform1f(time_at, time);
		gl.uniform2f(turn_at, x, y);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
}
