// Vanilla JS particle runtime: Canvas 2D, typed arrays, no dependencies, no WebGL.
// Everything lives in one factory so the studio can inline its source verbatim into exports.
// The exporter edits this source as text (drops defineElement, unused custom defaults and extra
// return keys), so keep defineElement, the one-line formula/sdf/cloud defaults and return line intact.
function createParticleFX(SHAPES) {
	const TAU = Math.PI * 2;
	const HALF_PI = Math.PI / 2;

	// sin/cos lookup tables: angle -> index via ((angle * LUT_SCALE) | 0) & LUT_MASK
	const LUT_SIZE = 4096;
	const LUT_MASK = LUT_SIZE - 1;
	const LUT_SCALE = LUT_SIZE / TAU;
	const SIN = new Float32Array(LUT_SIZE);
	const COS = new Float32Array(LUT_SIZE);
	for (let k = 0; k < LUT_SIZE; k++) {
		SIN[k] = Math.sin(k / LUT_SCALE);
		COS[k] = Math.cos(k / LUT_SCALE);
	}

	// projection and monochrome shading
	const CAM_DIST = 3.4;
	const MIN_DEPTH = 0.2;
	const BASE_SCALE = 0.42;
	const SHADE_SHIFT = 6;
	const SHADE_LEVELS = 1 << SHADE_SHIFT;
	const SHADE_MAX = SHADE_LEVELS - 1;
	const DEPTH_RANGE = 0.35;
	const NEAR_DEPTH = 0.62;
	const MIN_FADE = 0.28;
	const SPLAT_GAIN = 2;
	const PALETTE_SIZE = 256;
	const COLOR_RADIUS = 1.3;
	const CUT_RADIUS = 1.35;
	const LUMA_R = 0.299;
	const LUMA_G = 0.587;
	const LUMA_B = 0.114;
	const INK_LIT = 0.84;
	const NORMAL_EPS = 1e-6;
	const FLAT_RATIO = 0.38;
	const DOME_LIFT = 0.72;
	const DOME_CURVE = 0.45;
	const DOME_MIN_LIFT = 0.2;
	const GRAIN_GAIN = 0.42;
	const DOF_DIM = 1.35;
	const LINK_SAMPLE = 280;
	const LINK_SPAN = 0.16;

	// lighting: directions are in view space (+x right, +y up, +z toward the viewer)
	const MAX_LIGHTS = 2;
	const KEY_WRAP = 0.35;
	const INV_KEY_WRAP = 1 / (1 + KEY_WRAP);
	const FILL_AZ = -2.1;
	const FILL_EL = -0.15;
	const FILL_WEIGHT = 0.32;
	const FILL_WRAP = 0.65;
	const INV_FILL_WRAP = 1 / (1 + FILL_WRAP);
	const RIM_AZ = Math.PI * 0.85;
	const RIM_EL = 0.45;
	const RIM_BIAS = 0.35;
	const INV_RIM_BIAS = 1 / (1 + RIM_BIAS);
	const RIM_SUBTLE = 0.5;
	const SPEC_GAIN = 0.75;
	const TONE_WHITE = 0.65;
	const DYNAMIC_BOB = 0.35;
	const BOB_RATE = 0.7;
	const LIGHT_EASE = 8;

	// motion
	const SCATTER = 2.2;
	const SCATTER_SALT = 0x9e3779b9;
	const SWIRL_CORE = 0.25;
	const WAVE_FREQ = 3;
	const WAVE_RATE = 2;
	const PULSE_RATE = TAU * 1.2;
	const MAX_DT = 0.05;

	// sizing and adaptive quality
	const DPR_CAP = 1.5;
	const MAX_PIXELS = 1600000;
	const MIN_SIDE = 16;
	const MIN_COUNT = 200;
	const MIN_ADAPT = 0.15;
	const ADAPT_DOWN = 0.85;
	const ADAPT_UP = 1.15;
	const LOAD_HIGH = 0.7;
	const LOAD_LOW = 0.35;
	const DOWN_FRAMES = 20;
	const UP_FRAMES = 120;
	const FRAME_SLACK = 1.5;
	const SMOOTHING = 0.1;

	const TIERS = {
		potato: { scale: 0.5, fps: 30, count: 0.5, smooth: false },
		normal: { scale: 0.75, fps: 60, count: 1, smooth: true },
		ultra: { scale: 1, fps: 60, count: 1, smooth: true },
	};

	const DEFAULTS = {
		v: 1,
		seed: 7,
		shape: 'galaxy',
		params: { a: 0.5, b: 0.5, c: 0.5 },
		formula: { x: 'cos(u*TAU)*sin(v*PI)', y: 'cos(v*PI)', z: 'sin(u*TAU)*sin(v*PI)' },
		sdf: 'sin(x*4)*cos(y*4)+sin(y*4)*cos(z*4)+sin(z*4)*cos(x*4)',
		cloud: '',
		count: 8000,
		mods: { twist: 0, noise: 0, mirror: false, cut: 0, cutAngle: 0, bend: 0, taper: 0, spherize: 0, curl: 0, radial: 1, hollow: 0, voxel: 0 },
		motion: { speed: 1, spin: 0.25, yaw: 0, tilt: 0.35, swirl: 0, wave: 0, pulse: 0, morph: 6 },
		color: { mode: 'index', stops: ['#383838', '#787878', '#bdbdbd', '#ffffff'] },
		light: { mode: 'off', angle: 0.6, height: 0.5, speed: 0.5, strength: 1, ambient: 0.25, rim: 0.55, specular: 0.45 },
		render: { bg: '#000000', transparent: false, trail: 0.35, size: 2, zoom: 1, x: 0, y: 0, z: 0, smooth: true, style: 'soft', contrast: 1, gamma: 1, grain: 0, dof: 0, focus: 0, links: 0, quality: 'normal', auto: true },
	};

	const HEAVY_KEYS = ['shape', 'seed', 'params', 'formula', 'sdf', 'cloud', 'count'];
	const HEAVY_MODS = ['twist', 'noise', 'mirror', 'bend', 'taper', 'spherize', 'curl', 'radial', 'hollow', 'voxel'];
	const LUT_KEYS = ['bg', 'contrast', 'gamma'];

	function clone(obj) {
		return JSON.parse(JSON.stringify(obj));
	}

	function merge(dst, src) {
		for (const key in src) {
			const value = src[key];
			if (Array.isArray(value)) {
				dst[key] = value.slice();
			} else if (value && typeof value === 'object') {
				if (!dst[key] || typeof dst[key] !== 'object') dst[key] = {};
				merge(dst[key], value);
			} else {
				dst[key] = value;
			}
		}
		return dst;
	}

	function hexToGray(hex) {
		const v = parseInt(String(hex).slice(1), 16);
		if (!isFinite(v)) return 0;
		const g = Math.round(LUMA_R * ((v >> 16) & 255) + LUMA_G * ((v >> 8) & 255) + LUMA_B * (v & 255));
		return Math.max(0, Math.min(255, g));
	}

	function grayToHex(gray) {
		const c = Math.max(0, Math.min(255, Math.round(gray)))
			.toString(16)
			.padStart(2, '0');
		return '#' + c + c + c;
	}

	function mulberry32(seed) {
		let a = seed >>> 0;
		return function () {
			a = (a + 0x6d2b79f5) | 0;
			let t = Math.imul(a ^ (a >>> 15), a | 1);
			t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	function mount(host, userPreset, opts) {
		opts = opts || {};
		const s = merge(clone(DEFAULTS), userPreset || {});
		const maxPixels = opts.maxPixels || MAX_PIXELS;
		const ownsHost = !host;
		if (ownsHost) {
			host = document.createElement('div');
			host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none';
			document.body.appendChild(host);
		}
		if (getComputedStyle(host).position === 'static') host.style.position = 'relative';

		const canvas = document.createElement('canvas');
		canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
		host.appendChild(canvas);
		const ctx = canvas.getContext('2d');
		const off = document.createElement('canvas');
		const octx = off.getContext('2d');

		const reduced = !opts.forceMotion && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const lut = new Uint32Array(PALETTE_SIZE * SHADE_LEVELS);
		const grayRamp = new Uint8Array(PALETTE_SIZE);
		const lightX = new Float32Array(MAX_LIGHTS);
		const lightY = new Float32Array(MAX_LIGHTS);
		const lightZ = new Float32Array(MAX_LIGHTS);
		const linkX = new Float32Array(LINK_SAMPLE);
		const linkY = new Float32Array(LINK_SAMPLE);
		const cursor = { x: 0, y: 0, gx: 0, gy: 0 };
		const lastBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, cx: 0, cy: 0, w: 0, h: 0, empty: true };

		let px, py, pz, tx, ty, tz, sp, pc, normX, normY, normZ;
		let cap = 0;
		let n = 0;
		let rw = 0;
		let rh = 0;
		let image = null;
		let buf = null;
		let ink = false;
		let bgCss = '#000000';
		let lights = 0;
		let cosY = 1;
		let sinY = 0;
		let cosP = 1;
		let sinP = 0;
		let viewX = 0;
		let viewY = 0;
		let viewZ = 1;
		let halfX = 0;
		let halfY = 0;
		let halfZ = 1;
		let rimX = 0;
		let rimY = 0;
		let rimZ = -1;
		let adapt = 1;
		let cost = 0;
		let slow = 0;
		let fast = 0;
		let fps = 60;
		let time = 0;
		let yaw = 0;
		let progress = 1;
		let raf = 0;
		let last = 0;
		let playing = true;
		let visible = true;
		let svgCollector = null;
		let svgLinks = null;

		function tierOf() {
			return TIERS[s.render.quality] || TIERS.normal;
		}

		function alloc(count) {
			if (count <= cap) return;
			const rnd = mulberry32(s.seed ^ SCATTER_SALT);
			const grow = (old, Type) => {
				const next = new Type(count);
				if (old) next.set(old);
				return next;
			};
			px = grow(px, Float32Array);
			py = grow(py, Float32Array);
			pz = grow(pz, Float32Array);
			tx = grow(tx, Float32Array);
			ty = grow(ty, Float32Array);
			tz = grow(tz, Float32Array);
			sp = grow(sp, Float32Array);
			pc = grow(pc, Uint8Array);
			normX = grow(normX, Float32Array);
			normY = grow(normY, Float32Array);
			normZ = grow(normZ, Float32Array);
			for (let i = cap; i < count; i++) {
				px[i] = (rnd() * 2 - 1) * SCATTER;
				py[i] = (rnd() * 2 - 1) * SCATTER;
				pz[i] = (rnd() * 2 - 1) * SCATTER;
				sp[i] = 0.5 + rnd();
			}
			cap = count;
		}

		function colorIndex(mode, i, o, rnd) {
			let t;
			if (mode === 'radius') t = Math.hypot(o[0], o[1], o[2]) / COLOR_RADIUS;
			else if (mode === 'height') t = (o[1] + 1) / 2;
			else if (mode === 'angle') t = Math.atan2(o[2], o[0]) / TAU + 0.5;
			else if (mode === 'random') t = rnd();
			else t = i / (n || 1);
			return Math.max(0, Math.min(255, (t * 255) | 0));
		}

		function buildLut() {
			const bg = hexToGray(s.render.bg);
			ink = bg > 127;
			bgCss = grayToHex(bg);
			const rawStops = Array.isArray(s.color.stops) && s.color.stops.length ? s.color.stops : DEFAULTS.color.stops;
			const stops = rawStops.map(hexToGray);
			const lastIdx = stops.length - 1;
			const contrast = Math.max(0.2, Math.min(3, s.render.contrast || 1));
			const gamma = Math.max(0.25, Math.min(3, s.render.gamma || 1));
			const invGamma = 1 / gamma;

			for (let c = 0; c < PALETTE_SIZE; c++) {
				const u = (c / (PALETTE_SIZE - 1)) * lastIdx;
				const i0 = Math.min(lastIdx, u | 0);
				const i1 = Math.min(lastIdx, i0 + 1);
				const f = u - i0;
				const g = stops[i0] + (stops[i1] - stops[i0]) * f;
				grayRamp[c] = g | 0;
				for (let sh = 0; sh < SHADE_LEVELS; sh++) {
					let k = sh / SHADE_MAX;
					k = Math.pow(Math.max(0, Math.min(1, k)), invGamma);
					k = Math.max(0, Math.min(1, (k - 0.5) * contrast + 0.5));
					if (ink) {
						const v = Math.round(Math.max(0, Math.min(255, g)));
						const a = Math.round(Math.max(0, Math.min(255, k * 255)));
						lut[(c << SHADE_SHIFT) | sh] = ((a & 255) << 24) | ((v & 255) << 16) | ((v & 255) << 8) | (v & 255);
					} else {
						const v = Math.round(Math.max(0, Math.min(255, g * k)));
						lut[(c << SHADE_SHIFT) | sh] = ((v & 255) << 24) | 0x00ffffff;
					}
				}
			}
		}

		function applyDeformers(o, i, rnd) {
			const m = s.mods;
			let x = o[0];
			let y = o[1];
			let z = o[2];

			if (m.radial > 1) {
				const copies = Math.max(1, Math.min(16, Math.round(m.radial)));
				const ang = ((i % copies) * TAU) / copies;
				const ca = Math.cos(ang);
				const sa = Math.sin(ang);
				const nx = x * ca - z * sa;
				const nz = x * sa + z * ca;
				x = nx;
				z = nz;
			}
			if (m.mirror && i & 1) x = -x;
			if (m.taper) {
				const k = Math.max(0.08, 1 + y * m.taper * 0.75);
				x *= k;
				z *= k;
			}
			if (m.bend) {
				const b = m.bend * 1.1;
				const ang = y * b;
				const ca = Math.cos(ang);
				const sa = Math.sin(ang);
				const rx = x + 1 / (b || 1e-4);
				x = rx * ca - 1 / (b || 1e-4);
				y = rx * sa;
			}
			if (m.twist) {
				const ang = y * m.twist;
				const ca = Math.cos(ang);
				const sa = Math.sin(ang);
				const nx = x * ca - z * sa;
				const nz = x * sa + z * ca;
				x = nx;
				z = nz;
			}
			if (m.spherize) {
				const r = Math.hypot(x, y, z) || 1;
				const k = m.spherize;
				const target = 1.02;
				const blend = 1 + (target / r - 1) * k;
				x *= blend;
				y *= blend;
				z *= blend;
			}
			if (m.curl) {
				const c = m.curl * 0.45;
				const f = 2.4;
				const dx = Math.sin(y * f) * Math.cos(z * f) - Math.cos(x * f) * Math.sin(z * f);
				const dy = Math.sin(z * f) * Math.cos(x * f) - Math.cos(y * f) * Math.sin(x * f);
				const dz = Math.sin(x * f) * Math.cos(y * f) - Math.cos(z * f) * Math.sin(y * f);
				x += dx * c;
				y += dy * c;
				z += dz * c;
			}
			if (m.hollow > 0) {
				const r = Math.hypot(x, y, z);
				const hole = m.hollow * 0.95;
				if (r < hole && r > 1e-5) {
					const push = hole / r;
					x *= push;
					y *= push;
					z *= push;
				}
			}
			if (m.voxel > 0) {
				const step = 0.02 + m.voxel * 0.22;
				x = Math.round(x / step) * step;
				y = Math.round(y / step) * step;
				z = Math.round(z / step) * step;
			}
			if (m.noise) {
				x += (rnd() * 2 - 1) * m.noise;
				y += (rnd() * 2 - 1) * m.noise;
				z += (rnd() * 2 - 1) * m.noise;
			}
			o[0] = x;
			o[1] = y;
			o[2] = z;
		}

		function buildTargets(snap) {
			const tier = tierOf();
			const targetCount = Math.max(MIN_COUNT, Math.round(s.count * tier.count * adapt));
			n = targetCount;
			alloc(n);
			const shapeDef = SHAPES[s.shape] || SHAPES.galaxy || Object.values(SHAPES)[0];
			const gen = shapeDef.gen;
			const rnd = mulberry32(s.seed);
			const o = new Float32Array(3);
			let minX = Infinity, maxX = -Infinity;
			let minY = Infinity, maxY = -Infinity;
			let minZ = Infinity, maxZ = -Infinity;

			for (let i = 0; i < n; i++) {
				o[0] = o[1] = o[2] = 0;
				gen(i, n, rnd, s.params, o, s);
				if (!isFinite(o[0])) o[0] = 0;
				if (!isFinite(o[1])) o[1] = 0;
				if (!isFinite(o[2])) o[2] = 0;
				applyDeformers(o, i, rnd);
				tx[i] = o[0];
				ty[i] = o[1];
				tz[i] = o[2];
				if (snap) {
					px[i] = o[0];
					py[i] = o[1];
					pz[i] = o[2];
				}
				pc[i] = colorIndex(s.color.mode, i, o, rnd);
				if (o[0] < minX) minX = o[0];
				if (o[0] > maxX) maxX = o[0];
				if (o[1] < minY) minY = o[1];
				if (o[1] > maxY) maxY = o[1];
				if (o[2] < minZ) minZ = o[2];
				if (o[2] > maxZ) maxZ = o[2];
			}

			const cx = (minX + maxX) * 0.5;
			const cy = (minY + maxY) * 0.5;
			const cz = (minZ + maxZ) * 0.5;
			const sx = maxX - minX;
			const sy = maxY - minY;
			const sz = maxZ - minZ;
			const maxSpan = Math.max(sx, sy, sz, NORMAL_EPS);
			const flatZ = sz / maxSpan < FLAT_RATIO;
			const flatY = sy / maxSpan < FLAT_RATIO;

			for (let i = 0; i < n; i++) {
				let nx = tx[i] - cx;
				let ny = ty[i] - cy;
				let nz = tz[i] - cz;
				if (flatZ) {
					const r2 = (nx * nx + ny * ny) / (maxSpan * maxSpan * 0.25 + NORMAL_EPS);
					nz += Math.max(DOME_MIN_LIFT, DOME_LIFT * (1 - r2 * DOME_CURVE)) * maxSpan * 0.5;
				} else if (flatY) {
					const r2 = (nx * nx + nz * nz) / (maxSpan * maxSpan * 0.25 + NORMAL_EPS);
					ny += Math.max(DOME_MIN_LIFT, DOME_LIFT * (1 - r2 * DOME_CURVE)) * maxSpan * 0.5;
				}
				const len = Math.hypot(nx, ny, nz);
				if (len > NORMAL_EPS) {
					normX[i] = nx / len;
					normY[i] = ny / len;
					normZ[i] = nz / len;
				} else {
					normX[i] = 0;
					normY[i] = 1;
					normZ[i] = 0;
				}
			}
			progress = snap ? 1 : 0;
		}

		function rebuildColors() {
			const rnd = mulberry32(s.seed + 17);
			const o = new Float32Array(3);
			for (let i = 0; i < n; i++) {
				o[0] = tx[i];
				o[1] = ty[i];
				o[2] = tz[i];
				pc[i] = colorIndex(s.color.mode, i, o, rnd);
			}
		}

		function setLightVec(idx, az, el) {
			const ce = Math.cos(el);
			lightX[idx] = Math.sin(az) * ce;
			lightY[idx] = Math.sin(el);
			lightZ[idx] = Math.cos(az) * ce;
		}

		function updateLights(dt) {
			const L = s.light;
			if (L.mode === 'off') {
				lights = 0;
				return;
			}
			lights = MAX_LIGHTS;
			let az = L.angle;
			let el = L.height * HALF_PI;
			if (L.mode === 'dynamic') {
				az += time * L.speed;
				el += Math.sin(time * BOB_RATE) * DYNAMIC_BOB;
			} else if (L.mode === 'cursor') {
				const ease = 1 - Math.exp(-LIGHT_EASE * dt);
				cursor.x += (cursor.gx - cursor.x) * ease;
				cursor.y += (cursor.gy - cursor.y) * ease;
				az = cursor.x * Math.PI * 0.85;
				el = -cursor.y * HALF_PI * 0.85;
			}
			setLightVec(0, az, el);
			setLightVec(1, az + FILL_AZ, el + FILL_EL);

			const ce = Math.cos(RIM_EL);
			rimX = Math.sin(az + RIM_AZ) * ce;
			rimY = Math.sin(RIM_EL);
			rimZ = Math.cos(az + RIM_AZ) * ce;

			const hx = lightX[0] + viewX;
			const hy = lightY[0] + viewY;
			const hz = lightZ[0] + viewZ;
			const hl = Math.hypot(hx, hy, hz) || 1;
			halfX = hx / hl;
			halfY = hy / hl;
			halfZ = hz / hl;
		}

		function resize() {
			const rect = host.getBoundingClientRect();
			const cssW = Math.max(MIN_SIDE, Math.round(rect.width));
			const cssH = Math.max(MIN_SIDE, Math.round(rect.height));
			const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
			const tier = tierOf();
			let w = Math.max(MIN_SIDE, Math.round(cssW * dpr * tier.scale));
			let h = Math.max(MIN_SIDE, Math.round(cssH * dpr * tier.scale));
			if (w * h > maxPixels) {
				const k = Math.sqrt(maxPixels / (w * h));
				w = Math.max(MIN_SIDE, Math.round(w * k));
				h = Math.max(MIN_SIDE, Math.round(h * k));
			}
			if (w === rw && h === rh) return;
			rw = w;
			rh = h;
			canvas.width = rw;
			canvas.height = rh;
			off.width = rw;
			off.height = rh;
			image = octx.createImageData(rw, rh);
			buf = new Uint32Array(image.data.buffer);
			ctx.fillStyle = bgCss;
			if (!s.render.transparent) ctx.fillRect(0, 0, rw, rh);
			if (!playing && n > 0) renderScene(0, ctx, rw, rh, false);
		}

		function plotPixel(x, y, col) {
			if (x < 0 || y < 0 || x >= rw || y >= rh) return;
			const idx = y * rw + x;
			const dst = buf[idx];
			if (ink) {
				if ((col >>> 24) > (dst >>> 24)) buf[idx] = col;
			} else {
				const a = (col >>> 24) + (dst >>> 24);
				const v = a > 255 ? 255 : a;
				buf[idx] = (v << 24) | 0x00ffffff;
			}
		}

		function plotSplat(fx, fy, cIdx, shade, size, style) {
			const ix = fx | 0;
			const iy = fy | 0;
			if (ix < -3 || iy < -3 || ix >= rw + 3 || iy >= rh + 3) return;
			const sh = Math.max(0, Math.min(SHADE_MAX, shade | 0));
			if (style === 'cross') {
				const col = lut[(cIdx << SHADE_SHIFT) | sh];
				plotPixel(ix, iy, col);
				const arm = Math.max(1, size | 0);
				for (let d = 1; d <= arm; d++) {
					plotPixel(ix - d, iy, col);
					plotPixel(ix + d, iy, col);
					plotPixel(ix, iy - d, col);
					plotPixel(ix, iy + d, col);
				}
				return;
			}
			if (style === 'halftone') {
				const radius = Math.max(0.6, (0.5 + (sh / SHADE_MAX) * 1.45) * (size * 0.72));
				const radI = Math.ceil(radius);
				const r2 = radius * radius;
				const col = lut[(cIdx << SHADE_SHIFT) | sh];
				for (let dy = -radI; dy <= radI; dy++) {
					for (let dx = -radI; dx <= radI; dx++) {
						if (dx * dx + dy * dy <= r2) plotPixel(ix + dx, iy + dy, col);
					}
				}
				return;
			}
			if (style === 'crisp' || !s.render.smooth || !tierOf().smooth) {
				const col = lut[(cIdx << SHADE_SHIFT) | sh];
				const r = Math.max(1, Math.round(size));
				const off0 = -((r - 1) >> 1);
				for (let dy = 0; dy < r; dy++) {
					for (let dx = 0; dx < r; dx++) {
						plotPixel(ix + off0 + dx, iy + off0 + dy, col);
					}
				}
				return;
			}
			const wx = fx - ix;
			const wy = fy - iy;
			const w00 = (1 - wx) * (1 - wy);
			const w10 = wx * (1 - wy);
			const w01 = (1 - wx) * wy;
			const w11 = wx * wy;
			const base = cIdx << SHADE_SHIFT;
			const g = Math.min(SHADE_MAX, sh * SPLAT_GAIN);
			if (size <= 1.2) {
				plotPixel(ix, iy, lut[base | Math.min(SHADE_MAX, (g * w00) | 0)]);
				plotPixel(ix + 1, iy, lut[base | Math.min(SHADE_MAX, (g * w10) | 0)]);
				plotPixel(ix, iy + 1, lut[base | Math.min(SHADE_MAX, (g * w01) | 0)]);
				plotPixel(ix + 1, iy + 1, lut[base | Math.min(SHADE_MAX, (g * w11) | 0)]);
			} else {
				const rad = size >= 2.5 ? 2 : 1;
				for (let dy = -rad + 1; dy <= rad; dy++) {
					for (let dx = -rad + 1; dx <= rad; dx++) {
						const dist = Math.hypot(dx - wx, dy - wy);
						const fall = 1 - dist / (rad + 0.65);
						if (fall > 0) {
							plotPixel(ix + dx, iy + dy, lut[base | Math.min(SHADE_MAX, (sh * fall * 1.15) | 0)]);
						}
					}
				}
			}
		}

		function renderScene(dt, targetCtx, w, h, collectSvg, sizeScale) {
			const m = s.motion;
			const r = s.render;
			const L = s.light;
			const mods = s.mods;
			const scaleMul = sizeScale || 1;
			const stepDt = reduced ? 0 : dt * m.speed;
			if (!collectSvg && !sizeScale) {
				time += stepDt;
				yaw += stepDt * m.spin;
			}
			const totalYaw = yaw + m.yaw;
			const totalTilt = m.tilt;

			cosY = COS[((totalYaw * LUT_SCALE) | 0) & LUT_MASK];
			sinY = SIN[((totalYaw * LUT_SCALE) | 0) & LUT_MASK];
			cosP = COS[((totalTilt * LUT_SCALE) | 0) & LUT_MASK];
			sinP = SIN[((totalTilt * LUT_SCALE) | 0) & LUT_MASK];

			updateLights(dt);

			const morphRate = 1 - Math.exp(-m.morph * dt);
			const doMorph = progress < 0.999 && !collectSvg;
			if (doMorph) progress = Math.min(1, progress + morphRate * 0.35);

			const minDim = Math.min(w, h);
			const projScale = minDim * BASE_SCALE * r.zoom * CAM_DIST;
			const ox = (0.5 + r.x) * w;
			const oy = (0.5 + r.y) * h;
			const zShift = r.z || 0;

			const cut = mods.cut || 0;
			const hasCut = cut > 0.001;
			const cutCos = hasCut ? Math.cos(mods.cutAngle || 0) : 1;
			const cutSin = hasCut ? Math.sin(mods.cutAngle || 0) : 0;
			const cutPlane = (0.5 - cut) * 2 * CUT_RADIUS;

			const doSwirl = Math.abs(m.swirl) > 0.001;
			const doWave = Math.abs(m.wave) > 0.001;
			const doPulse = Math.abs(m.pulse) > 0.001;
			const pulseMul = doPulse ? 1 + Math.sin(time * PULSE_RATE) * m.pulse : 1;

			const hasGrain = (r.grain || 0) > 0.001;
			const grainAmt = (r.grain || 0) * GRAIN_GAIN;
			const hasDof = (r.dof || 0) > 0.001;
			const focusDepth = CAM_DIST - (r.focus || 0);
			const dofAmt = r.dof || 0;
			const doLinks = (r.links || 0) > 0.01;
			const linkStep = doLinks ? Math.max(1, (n / LINK_SAMPLE) | 0) : 1;
			let linkCount = 0;

			let bMinX = Infinity, bMaxX = -Infinity;
			let bMinY = Infinity, bMaxY = -Infinity;

			if (!collectSvg) buf.fill(0);

			for (let i = 0; i < n; i++) {
				if (doMorph) {
					const k = Math.min(1, morphRate * sp[i]);
					px[i] += (tx[i] - px[i]) * k;
					py[i] += (ty[i] - py[i]) * k;
					pz[i] += (tz[i] - pz[i]) * k;
				}
				let x = px[i] * pulseMul;
				let y = py[i] * pulseMul;
				let z = pz[i] * pulseMul;

				if (doSwirl) {
					const r2 = x * x + z * z;
					const ang = (time * m.swirl) / (SWIRL_CORE + r2);
					const idx = ((ang * LUT_SCALE) | 0) & LUT_MASK;
					const ca = COS[idx];
					const sa = SIN[idx];
					const nx = x * ca - z * sa;
					z = x * sa + z * ca;
					x = nx;
				}
				if (doWave) {
					y += Math.sin(x * WAVE_FREQ + time * WAVE_RATE) * m.wave;
				}

				const x1 = x * cosY - z * sinY;
				const z1 = x * sinY + z * cosY;
				const y2 = y * cosP - z1 * sinP;
				const z2 = y * sinP + z1 * cosP;

				if (hasCut) {
					const projCut = x1 * cutCos + y2 * cutSin;
					if (projCut > cutPlane) continue;
				}

				const depth = CAM_DIST - (z2 + zShift);
				if (depth < MIN_DEPTH) continue;

				const invD = 1 / depth;
				const sx = ox + x1 * projScale * invD;
				const sy = oy - y2 * projScale * invD;

				const nxNorm = sx / w - 0.5;
				const nyNorm = sy / h - 0.5;
				if (nxNorm < bMinX) bMinX = nxNorm;
				if (nxNorm > bMaxX) bMaxX = nxNorm;
				if (nyNorm < bMinY) bMinY = nyNorm;
				if (nyNorm > bMaxY) bMaxY = nyNorm;

				const dFade = Math.max(MIN_FADE, Math.min(1, 1 - (depth - NEAR_DEPTH * CAM_DIST) * DEPTH_RANGE));
				let shade = dFade;

				if (lights > 0) {
					const rnx = normX[i] * cosY - normZ[i] * sinY;
					const rnz1 = normX[i] * sinY + normZ[i] * cosY;
					const rny = normY[i] * cosP - rnz1 * sinP;
					const rnz = normY[i] * sinP + rnz1 * cosP;

					const kd = Math.max(0, (rnx * lightX[0] + rny * lightY[0] + rnz * lightZ[0] + KEY_WRAP) * INV_KEY_WRAP);
					const fd = Math.max(0, (rnx * lightX[1] + rny * lightY[1] + rnz * lightZ[1] + FILL_WRAP) * INV_FILL_WRAP) * FILL_WEIGHT;
					const rimDot = 1 - Math.abs(rnz);
					const rimDir = Math.max(0, (rnx * rimX + rny * rimY + rnz * rimZ + RIM_BIAS) * INV_RIM_BIAS);
					const rimVal = rimDot * rimDot * (RIM_SUBTLE + rimDir) * L.rim;
					const specDot = Math.max(0, rnx * halfX + rny * halfY + rnz * halfZ);
					const specVal = Math.pow(specDot, 10) * SPEC_GAIN * L.specular;

					const lit = L.ambient + (kd + fd) * L.strength + rimVal + specVal * TONE_WHITE;
					const litWeight = ink ? Math.max(0.18, 1.15 - lit * 0.78) : lit;
					shade = Math.max(0, Math.min(1, dFade * litWeight));
				}

				let ptSize = r.size * scaleMul;
				if (hasDof) {
					const blur = Math.abs(depth - focusDepth) * dofAmt;
					ptSize = Math.min(4 * scaleMul, ptSize + blur * 1.4 * scaleMul);
					shade *= Math.max(0.18, 1 - blur * DOF_DIM * 0.45);
				}

				if (hasGrain) {
					const hsh = (((i * 2654435761) ^ ((sx | 0) * 374761393) ^ ((sy | 0) * 668265263)) >>> 0) / 4294967296;
					shade = Math.max(0, Math.min(1, shade + (hsh - 0.5) * grainAmt));
				}

				const shadeLvl = (shade * SHADE_MAX) | 0;
				const cIdx = pc[i];

				if (doLinks && i % linkStep === 0 && linkCount < LINK_SAMPLE && sx >= 0 && sy >= 0 && sx < w && sy < h) {
					linkX[linkCount] = sx;
					linkY[linkCount] = sy;
					linkCount++;
				}

				if (collectSvg) {
					if (sx >= -10 && sy >= -10 && sx <= w + 10 && sy <= h + 10) {
						svgCollector.push({ x: sx, y: sy, z: depth, r: ptSize * (r.style === 'halftone' ? 0.5 + shade : 0.65), col: lut[(cIdx << SHADE_SHIFT) | shadeLvl], shade });
					}
					continue;
				}

				plotSplat(sx, sy, cIdx, shadeLvl, ptSize, r.style || 'soft');
			}

			if (!collectSvg && !sizeScale) {
				if (bMinX <= bMaxX) {
					lastBounds.minX = bMinX;
					lastBounds.maxX = bMaxX;
					lastBounds.minY = bMinY;
					lastBounds.maxY = bMaxY;
					lastBounds.cx = (bMinX + bMaxX) * 0.5;
					lastBounds.cy = (bMinY + bMaxY) * 0.5;
					lastBounds.w = bMaxX - bMinX;
					lastBounds.h = bMaxY - bMinY;
					lastBounds.empty = false;
				} else {
					lastBounds.empty = true;
				}
			}

			if (collectSvg) {
				if (doLinks && linkCount > 1 && svgLinks) {
					const maxDist = minDim * LINK_SPAN * (0.4 + r.links * 0.9);
					const maxD2 = maxDist * maxDist;
					for (let a = 0; a < linkCount; a++) {
						const ax = linkX[a];
						const ay = linkY[a];
						let linksForPt = 0;
						for (let b = a + 1; b < linkCount && linksForPt < 3; b++) {
							const dx = ax - linkX[b];
							const dy = ay - linkY[b];
							const d2 = dx * dx + dy * dy;
							if (d2 > 9 && d2 < maxD2) {
								svgLinks.push({ x1: ax, y1: ay, x2: linkX[b], y2: linkY[b], op: (1 - Math.sqrt(d2) / maxDist) * 0.28 * r.links });
								linksForPt++;
							}
						}
					}
				}
				return;
			}

			octx.putImageData(image, 0, 0);
			if (r.transparent) {
				if (r.trail > 0.005) {
					targetCtx.save();
					targetCtx.globalCompositeOperation = 'destination-out';
					targetCtx.fillStyle = 'rgba(0,0,0,' + (1 - r.trail).toFixed(3) + ')';
					targetCtx.fillRect(0, 0, w, h);
					targetCtx.restore();
				} else {
					targetCtx.clearRect(0, 0, w, h);
				}
			} else if (r.trail > 0.005) {
				targetCtx.globalAlpha = 1 - r.trail;
				targetCtx.fillStyle = bgCss;
				targetCtx.fillRect(0, 0, w, h);
				targetCtx.globalAlpha = 1;
			} else {
				targetCtx.fillStyle = bgCss;
				targetCtx.fillRect(0, 0, w, h);
			}

			targetCtx.drawImage(off, 0, 0);

			if (doLinks && linkCount > 1) {
				const maxDist = minDim * LINK_SPAN * (0.4 + r.links * 0.9);
				const maxD2 = maxDist * maxDist;
				targetCtx.save();
				targetCtx.lineWidth = 0.75 * scaleMul;
				const strokeGray = ink ? 24 : 230;
				for (let a = 0; a < linkCount; a++) {
					const ax = linkX[a];
					const ay = linkY[a];
					let linksForPt = 0;
					for (let b = a + 1; b < linkCount && linksForPt < 3; b++) {
						const dx = ax - linkX[b];
						const dy = ay - linkY[b];
						const d2 = dx * dx + dy * dy;
						if (d2 > 9 && d2 < maxD2) {
							const alpha = (1 - Math.sqrt(d2) / maxDist) * 0.28 * r.links;
							targetCtx.strokeStyle = 'rgba(' + strokeGray + ',' + strokeGray + ',' + strokeGray + ',' + alpha.toFixed(3) + ')';
							targetCtx.beginPath();
							targetCtx.moveTo(ax, ay);
							targetCtx.lineTo(linkX[b], linkY[b]);
							targetCtx.stroke();
							linksForPt++;
						}
					}
				}
				targetCtx.restore();
			}
		}

		function adaptQuality(frameMs) {
			if (!s.render.auto) return;
			const budget = 1000 / tierOf().fps;
			cost = cost ? cost + (frameMs - cost) * SMOOTHING : frameMs;
			const load = cost / budget;
			if (load > LOAD_HIGH) {
				slow++;
				fast = 0;
				if (slow >= DOWN_FRAMES && adapt > MIN_ADAPT) {
					adapt = Math.max(MIN_ADAPT, adapt * ADAPT_DOWN);
					slow = 0;
					buildTargets(true);
				}
			} else if (load < LOAD_LOW) {
				fast++;
				slow = 0;
				if (fast >= UP_FRAMES && adapt < 1) {
					adapt = Math.min(1, adapt * ADAPT_UP);
					fast = 0;
					buildTargets(true);
				}
			}
		}

		function tick(now) {
			if (!playing || !visible) {
				raf = 0;
				return;
			}
			const tier = tierOf();
			const minGap = 1000 / tier.fps - FRAME_SLACK;
			if (last && now - last < minGap) {
				raf = requestAnimationFrame(tick);
				return;
			}
			const dt = last ? Math.min(MAX_DT, (now - last) / 1000) : 1 / 60;
			last = now;
			if (dt > 0) fps += (1 / dt - fps) * SMOOTHING;

			const t0 = performance.now();
			renderScene(dt, ctx, rw, rh, false);
			adaptQuality(performance.now() - t0);
			raf = requestAnimationFrame(tick);
		}

		function start() {
			if (!raf && playing && visible) {
				last = 0;
				raf = requestAnimationFrame(tick);
			}
		}

		function set(patch) {
			if (!patch) return;
			const prevQuality = s.render.quality;
			const prevColorMode = s.color.mode;
			const prevStops = JSON.stringify(s.color.stops);
			let heavy = false;
			let lutDirty = false;

			for (let i = 0; i < HEAVY_KEYS.length; i++) {
				if (HEAVY_KEYS[i] in patch) heavy = true;
			}
			if (patch.mods) {
				for (let i = 0; i < HEAVY_MODS.length; i++) {
					if (HEAVY_MODS[i] in patch.mods) heavy = true;
				}
			}
			if (patch.render) {
				for (let i = 0; i < LUT_KEYS.length; i++) {
					if (LUT_KEYS[i] in patch.render) lutDirty = true;
				}
			}

			merge(s, patch);
			if (s.render.quality !== prevQuality) resize();
			if (lutDirty || JSON.stringify(s.color.stops) !== prevStops) buildLut();
			if (heavy) buildTargets(!playing);
			else if (s.color.mode !== prevColorMode) rebuildColors();

			if (!playing) renderScene(0, ctx, rw, rh, false);
		}

		function toSvg() {
			const w = Math.max(320, Math.round(host.clientWidth || rw || 800));
			const h = Math.max(320, Math.round(host.clientHeight || rh || 800));
			svgCollector = [];
			svgLinks = [];
			renderScene(0, ctx, w, h, true);
			svgCollector.sort((a, b) => b.z - a.z);
			const out = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">'];
			if (!s.render.transparent) out.push('<rect width="100%" height="100%" fill="' + bgCss + '"/>');
			if (svgLinks.length) {
				const linkHex = grayToHex(ink ? 24 : 230);
				for (let i = 0; i < svgLinks.length; i++) {
					const ln = svgLinks[i];
					out.push('<line x1="' + ln.x1.toFixed(1) + '" y1="' + ln.y1.toFixed(1) + '" x2="' + ln.x2.toFixed(1) + '" y2="' + ln.y2.toFixed(1) + '" stroke="' + linkHex + '" stroke-opacity="' + ln.op.toFixed(3) + '" stroke-width="0.75"/>');
				}
			}
			const style = s.render.style;
			for (let i = 0; i < svgCollector.length; i++) {
				const pt = svgCollector[i];
				const hex = grayToHex(pt.col & 255);
				const op = Math.max(0.04, (pt.col >>> 24) / 255).toFixed(2);
				if (style === 'crisp') {
					const sz = (pt.r * 1.6).toFixed(1);
					out.push('<rect x="' + (pt.x - pt.r * 0.8).toFixed(1) + '" y="' + (pt.y - pt.r * 0.8).toFixed(1) + '" width="' + sz + '" height="' + sz + '" fill="' + hex + '" fill-opacity="' + op + '"/>');
				} else if (style === 'cross') {
					const arm = Math.max(1, pt.r * 1.2);
					const x = pt.x.toFixed(1);
					const y = pt.y.toFixed(1);
					out.push('<path d="M' + (pt.x - arm).toFixed(1) + ' ' + y + 'H' + (pt.x + arm).toFixed(1) + 'M' + x + ' ' + (pt.y - arm).toFixed(1) + 'V' + (pt.y + arm).toFixed(1) + '" stroke="' + hex + '" stroke-opacity="' + op + '" stroke-width="1"/>');
				} else {
					out.push('<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="' + pt.r.toFixed(1) + '" fill="' + hex + '" fill-opacity="' + op + '"/>');
				}
			}
			out.push('</svg>');
			svgCollector = null;
			svgLinks = null;
			return out.join('\n');
		}

		function snapshot(scale) {
			const mult = Math.max(1, Math.min(4, scale || 1));
			const baseW = Math.max(64, Math.round(host.clientWidth || rw));
			const baseH = Math.max(64, Math.round(host.clientHeight || rh));
			const sw = Math.min(4096, Math.round(baseW * mult));
			const sh = Math.min(4096, Math.round(baseH * mult));
			const prevW = rw;
			const prevH = rh;
			const prevBuf = buf;
			const prevImg = image;
			const snapCanvas = document.createElement('canvas');
			snapCanvas.width = sw;
			snapCanvas.height = sh;
			const snapCtx = snapCanvas.getContext('2d');
			rw = sw;
			rh = sh;
			off.width = sw;
			off.height = sh;
			image = octx.createImageData(sw, sh);
			buf = new Uint32Array(image.data.buffer);
			const savedTrail = s.render.trail;
			s.render.trail = 0;
			renderScene(0, snapCtx, sw, sh, false, mult);
			s.render.trail = savedTrail;
			rw = prevW;
			rh = prevH;
			off.width = prevW;
			off.height = prevH;
			image = prevImg;
			buf = prevBuf;
			return snapCanvas.toDataURL('image/png');
		}

		function onPointerMove(e) {
			const rect = host.getBoundingClientRect();
			if (!rect.width || !rect.height) return;
			cursor.gx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			cursor.gy = ((e.clientY - rect.top) / rect.height) * 2 - 1;
		}

		function onVisibility() {
			visible = !document.hidden;
			if (visible) start();
		}

		const ro = new ResizeObserver(resize);
		ro.observe(host);
		window.addEventListener('pointermove', onPointerMove, { passive: true });
		document.addEventListener('visibilitychange', onVisibility);

		buildLut();
		resize();
		buildTargets(true);
		renderScene(0, ctx, rw, rh, false);
		start();

		return {
			set,
			getPreset: () => clone(s),
			play() {
				playing = true;
				start();
			},
			pause() {
				playing = false;
			},
			resize,
			resetYaw() {
				yaw = 0;
				if (!playing) renderScene(0, ctx, rw, rh, false);
			},
			stats: () => ({ fps, n, w: rw, h: rh }),
			bounds: () => Object.assign({}, lastBounds),
			toSvg,
			snapshot,
			canvas,
			destroy() {
				playing = false;
				cancelAnimationFrame(raf);
				ro.disconnect();
				window.removeEventListener('pointermove', onPointerMove);
				document.removeEventListener('visibilitychange', onVisibility);
				if (ownsHost) host.remove();
				else canvas.remove();
			},
		};
	}

	function defineElement(tag) {
		tag = tag || 'particle-fx';
		if (customElements.get(tag)) return;
		customElements.define(
			tag,
			class extends HTMLElement {
				connectedCallback() {
					let preset = {};
					try {
						preset = JSON.parse(this.getAttribute('preset') || '{}');
					} catch (e) {}
					this._fx = mount(this, preset);
				}
				disconnectedCallback() {
					if (this._fx) this._fx.destroy();
				}
			}
		);
	}

	return { mount, defineElement, defaults: DEFAULTS, shapes: SHAPES, clone, merge };
}
