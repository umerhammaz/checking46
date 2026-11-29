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
	const FORMULA_ARGS = 't,u,v,a,b,c,i,n';
	const FORMULA_NAMES = ['t', 'u', 'v', 'a', 'b', 'c', 'i', 'n', 'sin', 'cos', 'tan', 'abs', 'sqrt', 'pow', 'exp', 'log', 'atan2', 'min', 'max', 'floor', 'PI', 'TAU'];
	// no ; = quotes, brackets or braces: a formula can only be arithmetic on the names above
	const FORMULA_CHARS = /^[\w\s.+\-*/%(),<>?:&|!]*$/;
	const FORMULA_NUMBER = /(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/gi;
	const FORMULA_IDENT = /[A-Za-z_]\w*/g;

	// path-walking shapes (fern, lorenz) keep their state here; i === 0 restarts the walk
	const walk = { x: 0, y: 0, z: 0 };
	// formula shape: compiled once per rebuild
	const compiled = { fns: [] };

	// user formulas reach new Function only after the character and name checks pass
	function compileFormula(expr) {
		const text = String(expr);
		const names = text.replace(FORMULA_NUMBER, '').match(FORMULA_IDENT) || [];
		if (!FORMULA_CHARS.test(text) || names.some((name) => !FORMULA_NAMES.includes(name))) return null;
		const body = 'const { sin, cos, tan, abs, sqrt, pow, exp, log, atan2, min, max, floor, PI } = Math; const TAU = PI * 2; try { return (' + text + '); } catch (e) { return 0; }';
		try {
			return new Function(FORMULA_ARGS, body);
		} catch (e) {
			return null;
		}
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
			gen(i, n, rnd, p, o, s) {
				// x/y/z expressions come from the preset. t: 0..1 along the particles, u/v: random 0..1, a/b/c: params, i/n: index/count
				if (i === 0) compiled.fns = [s.formula.x, s.formula.y, s.formula.z].map(compileFormula);
				const t = i / n;
				const u = rnd();
				const v = rnd();
				for (let k = 0; k < 3; k++) {
					const fn = compiled.fns[k];
					o[k] = fn ? fn(t, u, v, p.a, p.b, p.c, i, n) : 0;
				}
			},
		},
	};
}