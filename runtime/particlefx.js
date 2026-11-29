// Vanilla JS particle runtime: Canvas 2D, typed arrays, no dependencies, no WebGL.
// Everything lives in one factory so the studio can inline its source verbatim into exports.
// The exporter edits this source as text (drops defineElement, the formula default and the extra
// return keys), so keep the defineElement function, the one-line formula default and the return line as they are.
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

	// projection and shading
	const CAM_DIST = 3.4;
	const MIN_DEPTH = 0.2;
	const BASE_SCALE = 0.42;
	const SHADE_SHIFT = 5;
	const SHADE_LEVELS = 1 << SHADE_SHIFT;
	const SHADE_MAX = SHADE_LEVELS - 1;
	const DEPTH_RANGE = 0.35;
	const NEAR_DEPTH = 0.62;
	const MIN_FADE = 0.3;
	const SPLAT_GAIN = 2;
	const PALETTE_SIZE = 256;
	const COLOR_RADIUS = 1.3;
	const LUMA_R = 0.299;
	const LUMA_G = 0.587;
	const LUMA_B = 0.114;
	const INK_LIT = 0.8;
	const NORMAL_EPS = 1e-6;

	// lighting: directions are in view space (+x right, +y up, +z toward the viewer)
	const MAX_LIGHTS = 3;
	const FILL_AZ = -2.2;
	const FILL_EL = 0.1;
	const FILL_WEIGHT = 0.4;
	const RIM_EL = 0.4;
	const RIM_WEIGHT = 0.6;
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

	// free movement
	const MOVE_EASE = 10;
	const DRAG_SENS = 0.008;
	const WHEEL_SENS = 0.0015;
	const TILT_LIMIT = 1.5;
	const ZOOM_MIN = 0.3;
	const ZOOM_MAX = 6;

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
		count: 8000,
		mods: { twist: 0, noise: 0, mirror: false },
		motion: { speed: 1, spin: 0.25, tilt: 0.35, swirl: 0, wave: 0, pulse: 0, morph: 6 },
		color: { mode: 'index', stops: ['#1b2a9c', '#00c6ff', '#7cffcb', '#f7ffd6'] },
		light: { mode: 'off', angle: 0.6, height: 0.5, speed: 0.5, strength: 1, ambient: 0.35 },
		move: { drag: false, zoom: false, pan: false },
		render: { bg: '#05060b', transparent: false, trail: 0.35, size: 2, zoom: 1, aspect: 'fill', smooth: true, quality: 'normal', auto: true },
	};

	// changing any of these needs the target points rebuilt
	const HEAVY_KEYS = ['shape', 'seed', 'params', 'formula', 'count', 'mods'];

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

	function home() {
		return { yaw: 0, tilt: 0, zoom: 1, x: 0, y: 0 };
	}

	function hexToRgb(hex) {
		const v = parseInt(hex.slice(1), 16);
		return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
	}

	function luma(rgb) {
		return (LUMA_R * rgb[0] + LUMA_G * rgb[1] + LUMA_B * rgb[2]) / 255;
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

	// host: element to fill (null = fixed full-screen background behind the page)
	function mount(host, userPreset, opts) {
		opts = opts || {};
		const s = merge(clone(DEFAULTS), userPreset || {});
		const ownsHost = !host;
		if (ownsHost) {
			host = document.createElement('div');
			host.style.cssText = 'position:fixed;inset:0;z-index:-1;pointer-events:none';
			document.body.appendChild(host);
		}
		if (getComputedStyle(host).position === 'static') host.style.position = 'relative';

		const canvas = document.createElement('canvas');
		canvas.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:block';
		host.appendChild(canvas);
		const ctx = canvas.getContext('2d');
		const off = document.createElement('canvas');
		const octx = off.getContext('2d');

		const reduced = !opts.forceMotion && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const lut = new Uint32Array(PALETTE_SIZE * SHADE_LEVELS);
		const lightX = new Float32Array(MAX_LIGHTS);
		const lightY = new Float32Array(MAX_LIGHTS);
		const lightZ = new Float32Array(MAX_LIGHTS);
		const lightW = new Float32Array(MAX_LIGHTS);
		const view = home();
		const goal = home();
		const cursor = { x: 0, y: 0, gx: 0, gy: 0 };

		let px, py, pz, tx, ty, tz, sp, pc, normX, normY, normZ;
		let cap = 0;
		let n = 0;
		let rw = 0;
		let rh = 0;
		let boxW = 1;
		let boxH = 1;
		let image = null;
		let buf = null;
		let ink = false;
		let lights = 0;
		let cosY = 1;
		let sinY = 0;
		let cosP = 1;
		let sinP = 0;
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
		let grab = null;
		let playing = true;
		let visible = true;

		function tierOf() {
			return TIERS[s.render.quality] || TIERS.normal;
		}

		function aspectOf() {
			const parts = String(s.render.aspect).split(':');
			const ratio = parts[0] / parts[1];
			return ratio > 0 && isFinite(ratio) ? ratio : 0;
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
			// new particles start scattered and fly into the shape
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
			else t = i / n;
			return Math.max(0, Math.min(1, t)) * (PALETTE_SIZE - 1);
		}

		// gradient stops x brightness -> packed ABGR color; brightness is carried by alpha
		function buildLut() {
			const stops = s.color.stops.map(hexToRgb);
			if (stops.length < 2) stops.push(stops[0]);
			const meanLuma = stops.reduce((sum, c) => sum + luma(c), 0) / stops.length;
			// dark ink on a light background: light removes ink instead of adding glow
			ink = meanLuma < luma(hexToRgb(s.render.bg));
			const segments = stops.length - 1;
			for (let c = 0; c < PALETTE_SIZE; c++) {
				const pos = (c / (PALETTE_SIZE - 1)) * segments;
				const k = Math.min(segments - 1, Math.floor(pos));
				const u = pos - k;
				const lo = stops[k];
				const hi = stops[k + 1];
				const red = (lo[0] + (hi[0] - lo[0]) * u) | 0;
				const green = (lo[1] + (hi[1] - lo[1]) * u) | 0;
				const blue = (lo[2] + (hi[2] - lo[2]) * u) | 0;
				for (let d = 0; d < SHADE_LEVELS; d++) {
					const alpha = Math.round((255 * d) / SHADE_MAX);
					lut[(c << SHADE_SHIFT) | d] = ((alpha << 24) | (blue << 16) | (green << 8) | red) >>> 0;
				}
			}
		}

		function build() {
			n = Math.max(MIN_COUNT, Math.floor(s.count * tierOf().count * adapt));
			alloc(n);
			const shape = SHAPES[s.shape] || SHAPES[DEFAULTS.shape];
			const rnd = mulberry32(s.seed);
			const o = new Float32Array(3);
			const mods = s.mods;
			const mode = s.color.mode;
			for (let i = 0; i < n; i++) {
				shape.gen(i, n, rnd, s.params, o, s);
				if (!isFinite(o[0] + o[1] + o[2])) o[0] = o[1] = o[2] = 0;
				if (mods.mirror && i & 1) o[0] = -o[0];
				if (mods.twist) {
					const a = o[1] * mods.twist;
					const c = Math.cos(a);
					const sn = Math.sin(a);
					const x = o[0] * c + o[2] * sn;
					o[2] = o[2] * c - o[0] * sn;
					o[0] = x;
				}
				if (mods.noise) {
					o[0] += (rnd() - 0.5) * mods.noise;
					o[1] += (rnd() - 0.5) * mods.noise;
					o[2] += (rnd() - 0.5) * mods.noise;
				}
				tx[i] = o[0];
				ty[i] = o[1];
				tz[i] = o[2];
				// fake surface normal: direction from the center, used by the lights
				const len = Math.hypot(o[0], o[1], o[2]);
				const inv = len > NORMAL_EPS ? 1 / len : 0;
				normX[i] = o[0] * inv;
				normY[i] = o[1] * inv;
				normZ[i] = o[2] * inv;
				pc[i] = colorIndex(mode, i, o, rnd);
			}
		}

		function applyRender() {
			const ratio = aspectOf();
			let cw = Math.max(1, host.clientWidth);
			let ch = Math.max(1, host.clientHeight);
			if (ratio) {
				if (cw / ch > ratio) cw = ch * ratio;
				else ch = cw / ratio;
			}
			boxW = cw;
			boxH = ch;
			canvas.style.width = cw + 'px';
			canvas.style.height = ch + 'px';
			const dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
			const k = Math.min(dpr * tierOf().scale, Math.sqrt(MAX_PIXELS / (cw * ch)));
			const w = Math.max(MIN_SIDE, Math.floor(cw * k));
			const h = Math.max(MIN_SIDE, Math.floor(ch * k));
			if (w !== rw || h !== rh) {
				rw = w;
				rh = h;
				canvas.width = w;
				canvas.height = h;
				off.width = w;
				off.height = h;
				image = octx.createImageData(w, h);
				buf = new Uint32Array(image.data.buffer);
			}
			buildLut();
		}

		// view-space light direction (azimuth, elevation) -> object space, so lights stay fixed to the camera
		function aim(k, az, el, weight) {
			const lx = Math.cos(el) * Math.sin(az);
			const ly = Math.sin(el);
			const lz = Math.cos(el) * Math.cos(az);
			const y = ly * cosP + lz * sinP;
			const z1 = lz * cosP - ly * sinP;
			lightX[k] = lx * cosY - z1 * sinY;
			lightY[k] = y;
			lightZ[k] = lx * sinY + z1 * cosY;
			lightW[k] = weight;
		}

		function setLights(dt) {
			const l = s.light;
			const el = l.height * HALF_PI;
			if (l.mode === 'studio') {
				// key + fill + rim
				aim(0, l.angle, el, 1);
				aim(1, l.angle + FILL_AZ, FILL_EL, FILL_WEIGHT);
				aim(2, l.angle + Math.PI, RIM_EL, RIM_WEIGHT);
				lights = 3;
			} else if (l.mode === 'dynamic') {
				aim(0, l.angle + time * l.speed, el + DYNAMIC_BOB * Math.sin(time * l.speed * BOB_RATE), 1);
				lights = 1;
			} else if (l.mode === 'cursor') {
				const ease = 1 - Math.exp(-LIGHT_EASE * dt);
				cursor.x += (cursor.gx - cursor.x) * ease;
				cursor.y += (cursor.gy - cursor.y) * ease;
				aim(0, cursor.x * HALF_PI, cursor.y * HALF_PI, 1);
				lights = 1;
			} else {
				lights = 0;
			}
		}

		// soft dot: keep the brightest of the overlapping particles, no color blending
		function plot(at, base, level) {
			const color = lut[base | ((Math.min(level * SPLAT_GAIN, SHADE_MAX) + 0.5) | 0)];
			if (color >>> 24 > buf[at] >>> 24) buf[at] = color;
		}

		// one fused pass per frame: motion -> spring toward target -> project -> light -> write pixel
		function render(dt) {
			const m = s.motion;
			const r = s.render;
			const l = s.light;
			const sdt = dt * m.speed;
			time += sdt;
			yaw += m.spin * sdt;
			const ease = 1 - Math.exp(-MOVE_EASE * dt);
			for (const key in view) view[key] += (goal[key] - view[key]) * ease;
			cosY = Math.cos(yaw + view.yaw);
			sinY = Math.sin(yaw + view.yaw);
			cosP = Math.cos(m.tilt + view.tilt);
			sinP = Math.sin(m.tilt + view.tilt);
			setLights(dt);
			const lightCount = lights;
			const ambient = l.ambient;
			const strength = l.strength;
			const a0 = 1 - Math.exp(-m.morph * dt);
			const scale = 1 + m.pulse * SIN[((time * PULSE_RATE * LUT_SCALE) | 0) & LUT_MASK];
			const swirl = m.swirl;
			const wave = m.wave;
			const cx = rw * (0.5 + view.x);
			const cy = rh * (0.5 + view.y);
			const S = Math.min(rw, rh) * BASE_SCALE * r.zoom * view.zoom;
			const size = Math.max(1, Math.round(r.size));
			const smooth = r.smooth && tierOf().smooth;
			const active = Math.floor(n * progress);

			buf.fill(0);
			for (let i = 0; i < active; i++) {
				let x = tx[i] * scale;
				let y = ty[i] * scale;
				let z = tz[i] * scale;
				if (swirl !== 0) {
					const k = (((swirl * time) / (SWIRL_CORE + Math.sqrt(x * x + z * z))) * LUT_SCALE | 0) & LUT_MASK;
					const nx = x * COS[k] + z * SIN[k];
					z = z * COS[k] - x * SIN[k];
					x = nx;
				}
				if (wave !== 0) y += wave * SIN[(((x * WAVE_FREQ + time * WAVE_RATE) * LUT_SCALE) | 0) & LUT_MASK];

				const a = a0 * sp[i];
				x = px[i] += (x - px[i]) * a;
				y = py[i] += (y - py[i]) * a;
				z = pz[i] += (z - pz[i]) * a;

				const x1 = x * cosY + z * sinY;
				const z1 = z * cosY - x * sinY;
				const y2 = y * cosP - z1 * sinP;
				const z2 = y * sinP + z1 * cosP;
				const depth = CAM_DIST - z2;
				if (depth < MIN_DEPTH) continue;
				const f = (S * CAM_DIST) / depth;
				const scrX = cx + x1 * f;
				const scrY = cy - y2 * f;

				// brightness = depth fade x light; far particles fade toward the background
				const d = Math.min(1, Math.max(0, z2 * DEPTH_RANGE + 0.5));
				let shade = MIN_FADE + (1 - MIN_FADE) * d;
				if (lightCount) {
					let sum = 0;
					for (let k = 0; k < lightCount; k++) {
						const dot = normX[i] * lightX[k] + normY[i] * lightY[k] + normZ[i] * lightZ[k];
						if (dot > 0) sum += dot * lightW[k];
					}
					const bright = Math.min(1, ambient + sum * strength);
					shade *= ink ? 1 - INK_LIT * bright : bright;
				}

				const base = pc[i] << SHADE_SHIFT;
				const sx = scrX | 0;
				const sy = scrY | 0;
				if (smooth) {
					if (scrX < 0 || scrY < 0 || sx >= rw - 1 || sy >= rh - 1) continue;
					const wx = scrX - sx;
					const wy = scrY - sy;
					const peak = shade * SHADE_MAX;
					const at = sy * rw + sx;
					plot(at, base, peak * (1 - wx) * (1 - wy));
					plot(at + 1, base, peak * wx * (1 - wy));
					plot(at + rw, base, peak * (1 - wx) * wy);
					plot(at + rw + 1, base, peak * wx * wy);
				} else {
					const side = d >= NEAR_DEPTH ? size : Math.max(1, size - 1);
					if (scrX < 0 || scrY < 0 || sx > rw - side || sy > rh - side) continue;
					const color = lut[base | ((shade * SHADE_MAX + 0.5) | 0)];
					let at = sy * rw + sx;
					for (let row = 0; row < side; row++, at += rw) {
						for (let col = 0; col < side; col++) buf[at + col] = color;
					}
				}
			}
			octx.putImageData(image, 0, 0);

			// trails = fade the previous frame instead of storing history
			ctx.globalAlpha = 1 - r.trail;
			if (r.transparent) {
				ctx.globalCompositeOperation = 'destination-out';
				ctx.fillStyle = '#000';
			} else {
				ctx.fillStyle = r.bg;
			}
			ctx.fillRect(0, 0, rw, rh);
			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = 'source-over';
			ctx.drawImage(off, 0, 0);
		}

		function retarget(value) {
			adapt = value;
			slow = 0;
			fast = 0;
			cost = 0;
			build();
		}

		// shed particles when the frame cost is too high, win them back when there is headroom
		function adaptQuality(budget) {
			const load = cost / budget;
			if (load > LOAD_HIGH) {
				fast = 0;
				if (++slow >= DOWN_FRAMES && adapt > MIN_ADAPT) retarget(adapt * ADAPT_DOWN);
			} else if (load < LOAD_LOW && adapt < 1) {
				slow = 0;
				if (++fast >= UP_FRAMES) retarget(Math.min(1, adapt * ADAPT_UP));
			} else {
				slow = 0;
				fast = 0;
			}
		}

		function frame(now) {
			raf = requestAnimationFrame(frame);
			const budget = 1000 / tierOf().fps;
			const elapsed = now - last;
			if (elapsed < budget - FRAME_SLACK) return;
			last = now;
			const start = performance.now();
			render(Math.min(elapsed / 1000, MAX_DT));
			cost += (performance.now() - start - cost) * SMOOTHING;
			fps += (1000 / elapsed - fps) * SMOOTHING;
			if (s.render.auto) adaptQuality(budget);
		}

		function wake() {
			if (raf || !playing || !visible || reduced) return;
			last = performance.now();
			raf = requestAnimationFrame(frame);
		}

		function sleep() {
			cancelAnimationFrame(raf);
			raf = 0;
		}

		function snap() {
			px.set(tx.subarray(0, n));
			py.set(ty.subarray(0, n));
			pz.set(tz.subarray(0, n));
		}

		// not animating (paused, hidden or reduced motion): show the settled state immediately
		function refresh() {
			if (raf) return;
			Object.assign(view, goal);
			cursor.x = cursor.gx;
			cursor.y = cursor.gy;
			snap();
			render(0);
		}

		// ---------- free movement (needs a host element that receives pointer events) ----------
		function onDown(e) {
			const mv = s.move;
			const pan = mv.pan && (e.button !== 0 || e.shiftKey);
			if (!pan && !(mv.drag && e.button === 0)) return;
			grab = { x: e.clientX, y: e.clientY, pan };
			host.setPointerCapture(e.pointerId);
		}

		function onMove(e) {
			if (!grab) return;
			const dx = e.clientX - grab.x;
			const dy = e.clientY - grab.y;
			grab.x = e.clientX;
			grab.y = e.clientY;
			if (grab.pan) {
				goal.x += dx / boxW;
				goal.y += dy / boxH;
			} else {
				goal.yaw += dx * DRAG_SENS;
				goal.tilt = Math.max(-TILT_LIMIT, Math.min(TILT_LIMIT, goal.tilt + dy * DRAG_SENS));
			}
			refresh();
		}

		function onUp() {
			grab = null;
		}

		function onWheel(e) {
			if (!s.move.zoom) return;
			e.preventDefault();
			goal.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, goal.zoom * Math.exp(-e.deltaY * WHEEL_SENS)));
			refresh();
		}

		function onReset() {
			const mv = s.move;
			if (!mv.drag && !mv.pan && !mv.zoom) return;
			Object.assign(goal, home());
			refresh();
		}

		function onMenu(e) {
			if (s.move.pan) e.preventDefault();
		}

		function onPointer(e) {
			const rect = host.getBoundingClientRect();
			cursor.gx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
			cursor.gy = 1 - ((e.clientY - rect.top) / rect.height) * 2;
			refresh();
		}

		function syncInput() {
			const mv = s.move;
			host.style.touchAction = mv.drag || mv.pan || mv.zoom ? 'none' : '';
			host.style.cursor = mv.drag ? 'grab' : '';
			// the cursor light listens on the window, so it also works for a background layer
			window[s.light.mode === 'cursor' ? 'addEventListener' : 'removeEventListener']('pointermove', onPointer);
		}

		const listeners = {
			pointerdown: onDown,
			pointermove: onMove,
			pointerup: onUp,
			pointercancel: onUp,
			wheel: onWheel,
			dblclick: onReset,
			contextmenu: onMenu,
		};

		function set(patch) {
			const heavy =
				HEAVY_KEYS.some((key) => key in patch) ||
				!!(patch.render && 'quality' in patch.render) ||
				!!(patch.color && 'mode' in patch.color);
			merge(s, patch);
			if (patch.render || patch.color) applyRender();
			if (patch.move || patch.light) syncInput();
			if (heavy) build();
			refresh();
		}

		const resizeObserver = new ResizeObserver(() => {
			applyRender();
			refresh();
		});
		const intersectionObserver = new IntersectionObserver((entries) => {
			visible = entries[entries.length - 1].isIntersecting;
			if (visible) wake();
			else sleep();
		});

		applyRender();
		build();
		syncInput();
		Object.keys(listeners).forEach((type) => host.addEventListener(type, listeners[type], { passive: false }));
		resizeObserver.observe(host);
		intersectionObserver.observe(host);
		if (reduced) refresh();
		else wake();

		return {
			play() {
				playing = true;
				wake();
			},
			pause() {
				playing = false;
				sleep();
			},
			set,
			morphTo(target) {
				set(typeof target === 'string' ? { shape: target } : target);
			},
			// loader mode: 0..1 reveals particles one by one
			setProgress(value) {
				progress = Math.max(0, Math.min(1, value));
				refresh();
			},
			getPreset() {
				return clone(s);
			},
			stats() {
				return { fps, n, w: rw, h: rh, adapt };
			},
			destroy() {
				sleep();
				resizeObserver.disconnect();
				intersectionObserver.disconnect();
				Object.keys(listeners).forEach((type) => host.removeEventListener(type, listeners[type]));
				window.removeEventListener('pointermove', onPointer);
				canvas.remove();
				if (ownsHost) host.remove();
			},
		};
	}

	// <particle-fx preset='{"shape":"galaxy"}'></particle-fx>
	function defineElement(tag) {
		tag = tag || 'particle-fx';
		if (customElements.get(tag)) return;
		customElements.define(
			tag,
			class extends HTMLElement {
				connectedCallback() {
					if (!this.style.display) this.style.display = 'block';
					this.fx = mount(this, JSON.parse(this.getAttribute('preset') || '{}'));
				}
				disconnectedCallback() {
					if (this.fx) this.fx.destroy();
				}
			}
		);
	}

	return { mount, defineElement, shapes: SHAPES, defaults: DEFAULTS, merge, clone };
}