// Shape library: each generator maps a particle index to one target point, roughly inside [-1.3, 1.3]^3.
// gen(i, n, rnd, p, o, s): rnd = seeded PRNG, p = { a, b, c } in 0..1, o = Float32Array(3) output, s = whole preset.
function createShapes() {
	const TAU = Math.PI * 2;
	const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

	const MIDRIB_SHARE = 0.08;
	const VEIN_COUNT = 8;
	const FLOWER_MAX_R = 2;
	const FLOWER_SCALE = 0.55;
	const PHYLLO_SCALE = 1.2;
	const JET_LENGTH = 1.3;
	const DISC_RADIUS = 1.2;
	const GALAXY_RADIUS = 1.3;
	const STAR_RADIUS = 1.3;
	const LORENZ_SIGMA = 10;
	const LORENZ_BETA = 8 / 3;
	const LORENZ_SPAN = 40;
	const LORENZ_MAX_DT = 0.01;
	const LORENZ_WARMUP = 300;
	const FERN_SCALE_X = 0.4;
	const FERN_SCALE_Y = 0.2;
	const CUBE_SCALE = 0.85;
	const KNOT_SCALE = 0.3;
	const LISSAJOUS_SCALE = 0.9;
	const LISSAJOUS_JITTER = 0.012;
	const MANDALA_LAYERS = 4;
	const AIZAWA_WARMUP = 200;
	const AIZAWA_DT = 0.008;
	const GYROID_STEPS = 8;
	const SDF_STEPS = 10;
	const SDF_RETRIES = 6;
	const SDF_EPS = 0.004;
	const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	const CLOUD_MAX = 4095;
	const CLOUD_SPAN = 3;
	const CLOUD_HALF = 1.5;
	const MATH_NAMES = ['sin', 'cos', 'tan', 'abs', 'sqrt', 'pow', 'exp', 'log', 'atan2', 'min', 'max', 'floor', 'hypot', 'sign', 'clamp', 'mix', 'fract', 'mod', 'smoothstep', 'hash', 'noise3', 'PI', 'TAU'];
	const MATH_PRELUDE =
		'const { sin, cos, tan, abs, sqrt, pow, exp, log, atan2, min, max, floor, hypot, sign, PI } = Math;' +
		'const TAU = PI * 2;' +
		'const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);' +
		'const mix = (x, y, k) => x + (y - x) * k;' +
		'const fract = (x) => x - floor(x);' +
		'const mod = (x, y) => x - y * floor(x / y);' +
		'const smoothstep = (e0, e1, x) => { const k = clamp((x - e0) / (e1 - e0 || 1), 0, 1); return k * k * (3 - 2 * k); };' +
		'const hash = (x) => fract(sin(x * 127.1 + 311.7) * 43758.5453);' +
		'const noise3 = (x, y, z) => { const ix = floor(x), iy = floor(y), iz = floor(z), fx = x - ix, fy = y - iy, fz = z - iz;' +
		'const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);' +
		'const h = (dx, dy, dz) => hash((ix + dx) + (iy + dy) * 57 + (iz + dz) * 113);' +
		'return mix(mix(mix(h(0, 0, 0), h(1, 0, 0), ux), mix(h(0, 1, 0), h(1, 1, 0), ux), uy), mix(mix(h(0, 0, 1), h(1, 0, 1), ux), mix(h(0, 1, 1), h(1, 1, 1), ux), uy), uz); };';
	const FORMULA_ARGS = 't,u,v,a,b,c,i,n';
	const FORMULA_NAMES = ['t', 'u', 'v', 'a', 'b', 'c', 'i', 'n'].concat(MATH_NAMES);
	const SDF_ARGS = 'x,y,z,a,b,c';
	const SDF_NAMES = ['x', 'y', 'z', 'a', 'b', 'c'].concat(MATH_NAMES);
	// no ; = quotes, brackets or braces: a formula can only be arithmetic on the names above
	const FORMULA_CHARS = /^[\w\s.+\-*/%(),<>?:&|!]*$/;
	const FORMULA_NUMBER = /(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/gi;
	const FORMULA_IDENT = /[A-Za-z_]\w*/g;

	// path-walking shapes (fern, lorenz, aizawa) keep their state here; i === 0 restarts the walk
	const walk = { x: 0, y: 0, z: 0 };
	// formula and sdf shapes: compiled once per rebuild
	const compiled = { fns: [], sdfFn: null, formulaErr: '', sdfErr: '' };
	// decoded 12-bit point-cloud cache
	const cloudCache = { raw: '', count: 0, pts: null, lut: null };

	// user formulas reach new Function only after the character and name checks pass
	function compileExpr(expr, args, allowed) {
		const text = String(expr || '').trim();
		if (!text) return { fn: null, err: 'Empty expression' };
		if (!FORMULA_CHARS.test(text)) return { fn: null, err: 'Disallowed characters' };
		const names = text.replace(FORMULA_NUMBER, '').match(FORMULA_IDENT) || [];
		const bad = names.find((name) => !allowed.includes(name));
		if (bad) return { fn: null, err: 'Unknown identifier: ' + bad };
		const body = MATH_PRELUDE + ' try { return (' + text + '); } catch (e) { return 0; }';
		try {
			return { fn: new Function(args, body), err: '' };
		} catch (e) {
			return { fn: null, err: e.message || 'Syntax error' };
		}
	}

	function decodeCloud(raw) {
		const str = String(raw || '');
		if (str === cloudCache.raw && cloudCache.pts) return cloudCache;
		if (!cloudCache.lut) {
			cloudCache.lut = new Int8Array(128).fill(-1);
			for (let k = 0; k < B64.length; k++) cloudCache.lut[B64.charCodeAt(k)] = k;
		}
		const count = Math.floor(str.length / 6);
		const pts = new Float32Array(count * 3);
		const lut = cloudCache.lut;
		const at = (k) => {
			const c = str.charCodeAt(k);
			return c < 128 ? lut[c] : -1;
		};
		let valid = 0;
		for (let i = 0; i < count; i++) {
			const off = i * 6;
			const a0 = at(off);
			const a1 = at(off + 1);
			const b0 = at(off + 2);
			const b1 = at(off + 3);
			const c0 = at(off + 4);
			const c1 = at(off + 5);
			if (a0 < 0 || a1 < 0 || b0 < 0 || b1 < 0 || c0 < 0 || c1 < 0) continue;
			pts[valid * 3] = (((a0 << 6) | a1) / CLOUD_MAX) * CLOUD_SPAN - CLOUD_HALF;
			pts[valid * 3 + 1] = (((b0 << 6) | b1) / CLOUD_MAX) * CLOUD_SPAN - CLOUD_HALF;
			pts[valid * 3 + 2] = (((c0 << 6) | c1) / CLOUD_MAX) * CLOUD_SPAN - CLOUD_HALF;
			valid++;
		}
		cloudCache.raw = str;
		cloudCache.count = valid;
		cloudCache.pts = pts;
		return cloudCache;
	}

	function aizawaStep(alpha, dt) {
		const b = 0.7;
		const c = 0.6;
		const d = 3.5;
		const e = 0.25;
		const f = 0.1;
		const x = walk.x;
		const y = walk.y;
		const z = walk.z;
		const dx = (z - b) * x - d * y;
		const dy = d * x + (z - b) * y;
		const dz = c + alpha * z - (z * z * z) / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x;
		walk.x += dx * dt;
		walk.y += dy * dt;
		walk.z += dz * dt;
	}

	// cheap bell-shaped random in [-1, 1]
	function soft(rnd) {
		return (rnd() + rnd() + rnd() - 1.5) / 1.5;
	}

	function lorenzStep(rho, dt) {
		const dx = LORENZ_SIGMA * (walk.y - walk.x);
		const dy = walk.x * (rho - walk.z) - walk.y;
		const dz = walk.x * walk.y - LORENZ_BETA * walk.z;
		walk.x += dx * dt;
		walk.y += dy * dt;
		walk.z += dz * dt;
	}

	return {
		// ---------- Nature ----------
		leaf: {
			group: 'Nature',
			gen(i, n, rnd, p, o) {
				// a: curl, b: width, c: vein share
				const kind = rnd();
				let t = rnd();
				let s = rnd() * 2 - 1;
				if (kind < MIDRIB_SHARE) {
					s = 0;
				} else if (kind < MIDRIB_SHARE + p.c * 0.5) {
					const station = (Math.floor(rnd() * VEIN_COUNT) + 1) / (VEIN_COUNT + 1);
					const k = rnd();
					t = Math.min(1, station + k * 0.12);
					s = (rnd() < 0.5 ? -1 : 1) * k;
				}
				const edge = (0.2 + p.b * 0.5) * Math.sin(Math.PI * Math.pow(t, 0.7));
				o[0] = s * edge;
				o[1] = t * 2 - 1;
				o[2] = p.a * (s * s * edge * 1.5 + t * t * 0.6 - 0.3);
			},
		},
		flower: {
			group: 'Nature',
			gen(i, n, rnd, p, o) {
				// Gielis superformula. a: petals, b: sharpness, c: petal roundness
				const petals = 2 + Math.round(p.a * 10);
				const n1 = 0.4 + p.b * 1.6;
				const n23 = 0.5 + p.c * 3;
				const phi = rnd() * TAU;
				const arg = (petals * phi) / 4;
				const sum = Math.pow(Math.abs(Math.cos(arg)), n23) + Math.pow(Math.abs(Math.sin(arg)), n23);
				const edge = Math.min(Math.pow(sum, -1 / n1), FLOWER_MAX_R) * FLOWER_SCALE;
				const fill = Math.sqrt(rnd());
				o[0] = edge * fill * Math.cos(phi);
				o[1] = edge * fill * Math.sin(phi);
				o[2] = fill * fill * 0.5 - 0.15 + (rnd() - 0.5) * 0.05;
			},
		},
		phyllotaxis: {
			group: 'Nature',
			gen(i, n, rnd, p, o) {
				// golden-angle spiral. a: bowl curvature, b: angle drift, c: ripple
				const r = Math.sqrt((i + 0.5) / n);
				const ang = i * (GOLDEN_ANGLE + (p.b - 0.5) * 0.1);
				o[0] = r * Math.cos(ang) * PHYLLO_SCALE;
				o[1] = (p.a - 0.5) * 2 * r * r + p.c * 0.1 * Math.sin(r * 18);
				o[2] = r * Math.sin(ang) * PHYLLO_SCALE;
			},
		},
		fern: {
			group: 'Nature',
			gen(i, n, rnd, p, o) {
				// Barnsley fern (chaos game). a: depth spread
				if (i === 0) {
					walk.x = 0;
					walk.y = 0;
				}
				const x = walk.x;
				const y = walk.y;
				const r = rnd();
				if (r < 0.01) {
					walk.x = 0;
					walk.y = 0.16 * y;
				} else if (r < 0.86) {
					walk.x = 0.85 * x + 0.04 * y;
					walk.y = -0.04 * x + 0.85 * y + 1.6;
				} else if (r < 0.93) {
					walk.x = 0.2 * x - 0.26 * y;
					walk.y = 0.23 * x + 0.22 * y + 1.6;
				} else {
					walk.x = -0.15 * x + 0.28 * y;
					walk.y = 0.26 * x + 0.24 * y + 0.44;
				}
				o[0] = walk.x * FERN_SCALE_X;
				o[1] = walk.y * FERN_SCALE_Y - 1;
				o[2] = (rnd() - 0.5) * p.a * 0.8;
			},
		},
		terrain: {
			group: 'Nature',
			gen(i, n, rnd, p, o) {
				// procedural ridge heightmap. a: frequency, b: amplitude, c: ridge sharpness
				const x = (rnd() * 2 - 1) * 1.15;
				const z = (rnd() * 2 - 1) * 1.15;
				const f = 1.6 + p.a * 3.8;
				const w1 = Math.sin(x * f) * Math.cos(z * f * 0.9);
				const w2 = Math.sin((x + z) * f * 1.7 + 1.1) * 0.5;
				const w3 = Math.cos((x - z) * f * 2.9 - 0.6) * 0.25;
				const raw = (w1 + w2 + w3) / 1.75;
				const ridged = 1 - Math.abs(raw);
				const h = raw * (1 - p.c) + (ridged * 2 - 1) * p.c;
				o[0] = x;
				o[1] = h * (0.18 + p.b * 0.65) - 0.1;
				o[2] = z;
			},
		},

		// ---------- Universe ----------
		blackhole: {
			group: 'Universe',
			gen(i, n, rnd, p, o) {
				// a: disc thickness, b: hole size, c: jet share
				if (rnd() < p.c * 0.25) {
					const h = (rnd() < 0.5 ? -1 : 1) * rnd() * JET_LENGTH;
					const spread = 0.02 + Math.abs(h) * 0.08;
					o[0] = soft(rnd) * spread;
					o[1] = h;
					o[2] = soft(rnd) * spread;
					return;
				}
				const inner = 0.12 + p.b * 0.25;
				const r = inner + (DISC_RADIUS - inner) * Math.pow(rnd(), 1.8);
				const ang = rnd() * TAU;
				o[0] = r * Math.cos(ang);
				o[1] = soft(rnd) * (0.01 + p.a * 0.08) * (0.3 + r);
				o[2] = r * Math.sin(ang);
			},
		},
		galaxy: {
			group: 'Universe',
			gen(i, n, rnd, p, o) {
				// a: arm count, b: winding, c: arm looseness
				const arms = 2 + Math.round(p.a * 4);
				const r = Math.pow(rnd(), 0.65) * GALAXY_RADIUS;
				const ang = (Math.floor(rnd() * arms) * TAU) / arms + r * (1.5 + p.b * 5) + soft(rnd) * (0.1 + p.c) * 0.8;
				o[0] = r * Math.cos(ang);
				o[1] = soft(rnd) * 0.12 * (1.2 - r);
				o[2] = r * Math.sin(ang);
			},
		},
		starfield: {
			group: 'Universe',
			gen(i, n, rnd, p, o) {
				// a: hollow shell, b: flattening
				const u = rnd() * 2 - 1;
				const ang = rnd() * TAU;
				const ring = Math.sqrt(1 - u * u);
				const r = (Math.cbrt(rnd()) * (1 - p.a) + p.a) * STAR_RADIUS;
				o[0] = r * ring * Math.cos(ang);
				o[1] = r * u * (1 - p.b * 0.8);
				o[2] = r * ring * Math.sin(ang);
			},
		},
		lorenz: {
			group: 'Universe',
			gen(i, n, rnd, p, o) {
				// strange attractor. a: rho (chaos), b: thickness
				const rho = 26 + p.a * 20;
				const dt = Math.min(LORENZ_SPAN / n, LORENZ_MAX_DT);
				if (i === 0) {
					walk.x = 1;
					walk.y = 1;
					walk.z = 1;
					for (let k = 0; k < LORENZ_WARMUP; k++) lorenzStep(rho, dt);
				}
				lorenzStep(rho, dt);
				const jitter = p.b * 0.06;
				o[0] = walk.x / 20 + soft(rnd) * jitter;
				o[1] = (walk.z - 25) / 25 + soft(rnd) * jitter;
				o[2] = walk.y / 25 + soft(rnd) * jitter;
			},
		},
		aizawa: {
			group: 'Universe',
			gen(i, n, rnd, p, o) {
				// strange attractor. a: chaos alpha, b: scatter, c: vertical lift
				const alpha = 0.88 + p.a * 0.14;
				if (i === 0) {
					walk.x = 0.1;
					walk.y = 0;
					walk.z = 0;
					for (let k = 0; k < AIZAWA_WARMUP; k++) aizawaStep(alpha, AIZAWA_DT);
				}
				aizawaStep(alpha, AIZAWA_DT);
				const jitter = p.b * 0.04;
				o[0] = walk.x * 0.72 + soft(rnd) * jitter;
				o[1] = (walk.z - 0.7) * (0.65 + p.c * 0.5) + soft(rnd) * jitter;
				o[2] = walk.y * 0.72 + soft(rnd) * jitter;
			},
		},

		// ---------- Geometry ----------
		cube: {
			group: 'Geometry',
			gen(i, n, rnd, p, o) {
				// a: share of points on edges, b: rounding toward a sphere
				const axis = Math.floor(rnd() * 3);
				const sign = rnd() < 0.5 ? -1 : 1;
				o[0] = rnd() * 2 - 1;
				o[1] = rnd() * 2 - 1;
				o[2] = rnd() * 2 - 1;
				if (rnd() < p.a) {
					o[(axis + 1) % 3] = sign;
					o[(axis + 2) % 3] = rnd() < 0.5 ? -1 : 1;
				} else {
					o[axis] = sign;
				}
				const k = CUBE_SCALE * (1 - p.b + p.b / Math.hypot(o[0], o[1], o[2]));
				o[0] *= k;
				o[1] *= k;
				o[2] *= k;
			},
		},
		torusknot: {
			group: 'Geometry',
			gen(i, n, rnd, p, o) {
				// a, b: winding numbers, c: tube thickness
				const t = (i / n) * TAU;
				const wind = 2 + Math.round(p.a * 3);
				const loop = 3 + Math.round(p.b * 4);
				const radius = 2 + Math.cos(loop * t);
				const tube = 0.01 + p.c * 0.12;
				o[0] = radius * Math.cos(wind * t) * KNOT_SCALE + soft(rnd) * tube;
				o[1] = radius * Math.sin(wind * t) * KNOT_SCALE + soft(rnd) * tube;
				o[2] = -Math.sin(loop * t) * KNOT_SCALE + soft(rnd) * tube;
			},
		},
		gyroid: {
			group: 'Geometry',
			gen(i, n, rnd, p, o) {
				// minimal surface. a: frequency, b: iso offset, c: spherical bound
				const f = 2.4 + p.a * 5.2;
				const iso = (p.b - 0.5) * 1.4;
				let x = (rnd() * 2 - 1) * 1.1;
				let y = (rnd() * 2 - 1) * 1.1;
				let z = (rnd() * 2 - 1) * 1.1;
				for (let k = 0; k < GYROID_STEPS; k++) {
					const sx = Math.sin(x * f), cx = Math.cos(x * f);
					const sy = Math.sin(y * f), cy = Math.cos(y * f);
					const sz = Math.sin(z * f), cz = Math.cos(z * f);
					const val = sx * cy + sy * cz + sz * cx - iso;
					const gx = f * (cx * cy - sz * sx);
					const gy = f * (cy * cz - sx * sy);
					const gz = f * (cz * cx - sy * sz);
					const g2 = gx * gx + gy * gy + gz * gz + 1e-4;
					const step = val / g2;
					x -= gx * step;
					y -= gy * step;
					z -= gz * step;
				}
				const r = Math.hypot(x, y, z) || 1;
				const limit = 1.12;
				if (r > limit && p.c > 0.05) {
					const s = (limit / r) * p.c + (1 - p.c);
					x *= s;
					y *= s;
					z *= s;
				}
				o[0] = Math.max(-1.25, Math.min(1.25, x));
				o[1] = Math.max(-1.25, Math.min(1.25, y));
				o[2] = Math.max(-1.25, Math.min(1.25, z));
			},
		},
		arch: {
			group: 'Geometry',
			gen(i, n, rnd, p, o) {
				// classical colonnade. a: arch count, b: height, c: aisle depth
				const bays = 2 + Math.round(p.a * 5);
				const span = 2.1 / bays;
				const h = 0.35 + p.b * 0.65;
				const depth = 0.2 + p.c * 0.9;
				const side = rnd() < 0.5 ? -1 : 1;
				const zBase = side * depth * 0.5 + (rnd() - 0.5) * 0.08;
				const kind = rnd();
				if (kind < 0.48) {
					const col = Math.floor(rnd() * (bays + 1));
					const cx = -1.05 + col * span;
					const ang = rnd() * TAU;
					const rad = 0.055 + (rnd() - 0.5) * 0.01;
					o[0] = cx + Math.cos(ang) * rad;
					o[1] = -h + rnd() * (h * 1.45);
					o[2] = zBase + Math.sin(ang) * rad;
				} else if (kind < 0.85) {
					const bay = Math.floor(rnd() * bays);
					const cx = -1.05 + (bay + 0.5) * span;
					const ang = rnd() * Math.PI;
					const rad = span * 0.5 * (0.88 + rnd() * 0.16);
					o[0] = cx + Math.cos(ang) * rad;
					o[1] = h * 0.45 + Math.sin(ang) * rad;
					o[2] = zBase + (rnd() - 0.5) * 0.06;
				} else {
					o[0] = (rnd() * 2 - 1) * 1.12;
					o[1] = rnd() < 0.5 ? -h - rnd() * 0.05 : h * 0.45 + span * 0.54 + rnd() * 0.08;
					o[2] = (rnd() * 2 - 1) * (depth * 0.55 + 0.08);
				}
			},
		},
		mobius: {
			group: 'Geometry',
			gen(i, n, rnd, p, o) {
				// mobius band. a: width, b: half-twists, c: thickness
				const u = rnd() * TAU;
				const v = (rnd() * 2 - 1) * (0.18 + p.a * 0.45);
				const twists = 1 + Math.round(p.b * 4);
				const half = (u * twists) * 0.5;
				const r = 0.85 + v * Math.cos(half);
				const thick = (rnd() - 0.5) * p.c * 0.12;
				o[0] = r * Math.cos(u) + thick;
				o[1] = v * Math.sin(half) + thick;
				o[2] = r * Math.sin(u) + thick;
			},
		},

		// ---------- Patterns ----------
		lissajous: {
			group: 'Patterns',
			gen(i, n, rnd, p, o) {
				// a, b, c: frequencies on x, y, z
				const t = (i / n) * TAU;
				const fx = 1 + Math.round(p.a * 4);
				const fy = 2 + Math.round(p.b * 4);
				const fz = 3 + Math.round(p.c * 4);
				o[0] = Math.sin(fx * t + 1.2) * LISSAJOUS_SCALE + soft(rnd) * LISSAJOUS_JITTER;
				o[1] = Math.sin(fy * t) * LISSAJOUS_SCALE + soft(rnd) * LISSAJOUS_JITTER;
				o[2] = Math.sin(fz * t + 0.4) * LISSAJOUS_SCALE + soft(rnd) * LISSAJOUS_JITTER;
			},
		},
		mandala: {
			group: 'Patterns',
			gen(i, n, rnd, p, o) {
				// a: symmetry, b: petal depth, c: layer spacing
				const sym = 3 + Math.round(p.a * 9);
				const layer = Math.floor(rnd() * MANDALA_LAYERS);
				const ang = rnd() * TAU;
				const petal = 1 + (0.25 + p.b * 0.5) * Math.cos(sym * ang + layer * Math.PI);
				const r = (0.2 + layer * 0.18) * petal * (1 - 0.12 * Math.pow(rnd(), 2));
				o[0] = r * Math.cos(ang);
				o[1] = r * Math.sin(ang);
				o[2] = (layer - (MANDALA_LAYERS - 1) / 2) * (0.05 + p.c * 0.25);
			},
		},

		// ---------- Custom ----------
		formula: {
			group: 'Custom',
			get error() {
				return compiled.formulaErr;
			},
			gen(i, n, rnd, p, o, s) {
				// x/y/z expressions come from the preset. t: 0..1 along the particles, u/v: random 0..1, a/b/c: params, i/n: index/count
				if (i === 0) {
					const axes = ['x', 'y', 'z'];
					const errs = [];
					compiled.fns = axes.map((ax) => {
						const res = compileExpr(s.formula && s.formula[ax], FORMULA_ARGS, FORMULA_NAMES);
						if (res.err) errs.push(ax + ': ' + res.err);
						return res.fn;
					});
					compiled.formulaErr = errs.join(' · ');
				}
				const t = i / n;
				const u = rnd();
				const v = rnd();
				for (let k = 0; k < 3; k++) {
					const fn = compiled.fns[k];
					o[k] = fn ? fn(t, u, v, p.a, p.b, p.c, i, n) : 0;
				}
			},
		},
		sdf: {
			group: 'Custom',
			get error() {
				return compiled.sdfErr;
			},
			gen(i, n, rnd, p, o, s) {
				if (i === 0) {
					const res = compileExpr(s.sdf, SDF_ARGS, SDF_NAMES);
					compiled.sdfFn = res.fn;
					compiled.sdfErr = res.err;
				}
				const fn = compiled.sdfFn;
				if (!fn) {
					o[0] = o[1] = o[2] = 0;
					return;
				}
				let bx = 0, by = 0, bz = 0, bestAbs = Infinity;
				for (let tries = 0; tries < SDF_RETRIES; tries++) {
					let x = (rnd() * 2 - 1) * 1.25;
					let y = (rnd() * 2 - 1) * 1.25;
					let z = (rnd() * 2 - 1) * 1.25;
					let val = 0;
					for (let k = 0; k < SDF_STEPS; k++) {
						val = fn(x, y, z, p.a, p.b, p.c);
						if (!isFinite(val)) break;
						if (Math.abs(val) < 0.008) break;
						const gx = (fn(x + SDF_EPS, y, z, p.a, p.b, p.c) - fn(x - SDF_EPS, y, z, p.a, p.b, p.c)) / (SDF_EPS * 2);
						const gy = (fn(x, y + SDF_EPS, z, p.a, p.b, p.c) - fn(x, y - SDF_EPS, z, p.a, p.b, p.c)) / (SDF_EPS * 2);
						const gz = (fn(x, y, z + SDF_EPS, p.a, p.b, p.c) - fn(x, y, z - SDF_EPS, p.a, p.b, p.c)) / (SDF_EPS * 2);
						const g2 = gx * gx + gy * gy + gz * gz;
						if (g2 < 1e-6 || !isFinite(g2)) break;
						const step = Math.max(-0.4, Math.min(0.4, val / g2));
						x -= gx * step;
						y -= gy * step;
						z -= gz * step;
					}
					const av = Math.abs(val);
					if (isFinite(av) && av < bestAbs && Math.abs(x) <= 1.35 && Math.abs(y) <= 1.35 && Math.abs(z) <= 1.35) {
						bestAbs = av;
						bx = x;
						by = y;
						bz = z;
						if (av < 0.03) break;
					}
				}
				o[0] = bx;
				o[1] = by;
				o[2] = bz;
			},
		},
		cloud: {
			group: 'Custom',
			gen(i, n, rnd, p, o, s) {
				const cache = decodeCloud(s.cloud);
				if (!cache.count) {
					o[0] = o[1] = o[2] = 0;
					return;
				}
				const idx = Math.floor((i * cache.count) / (n || 1)) % cache.count;
				const off = idx * 3;
				o[0] = cache.pts[off];
				o[1] = cache.pts[off + 1];
				o[2] = cache.pts[off + 2];
			},
		},
	};
}