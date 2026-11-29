// Vanilla JS particle runtime: Canvas 2D, typed arrays, no dependencies, no WebGL.
// Everything lives in one factory so the studio can inline its source verbatim into exports.
function createParticleFX(SHAPES) {
	const TAU = Math.PI * 2;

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

	// projection and depth shading
	const CAM_DIST = 3.4;
	const MIN_DEPTH = 0.2;
	const BASE_SCALE = 0.42;
	const DEPTH_BUCKETS = 8;
	const DEPTH_SHIFT = 3;
	const DEPTH_RANGE = 0.35;
	const NEAR_BUCKET = 5;
	const MIN_LIGHT = 0.3;
	const PALETTE_SIZE = 256;
	const COLOR_RADIUS = 1.3;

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
		potato: { scale: 0.5, fps: 30, count: 0.5 },
		normal: { scale: 0.75, fps: 60, count: 1 },
		ultra: { scale: 1, fps: 60, count: 1 },
	};

	const PALETTES = {
		aurora: ['#1b2a9c', '#00c6ff', '#7cffcb', '#f7ffd6'],
		ember: ['#4a0d0d', '#ff3d00', '#ffb300', '#fff4c2'],
		ocean: ['#031a33', '#0077b6', '#48cae4', '#e0fbfc'],
		neon: ['#ff00c8', '#7a00ff', '#00e5ff', '#b8ff00'],
		forest: ['#0f3d1e', '#2e8b3a', '#9be564', '#fff3a8'],
		mono: ['#5a5a6a', '#ffffff'],
	};

	const DEFAULTS = {
		v: 1,
		seed: 7,
		shape: 'galaxy',
		params: { a: 0.5, b: 0.5, c: 0.5 },
		count: 8000,
		mods: { twist: 0, noise: 0, mirror: false },
		motion: { speed: 1, spin: 0.25, tilt: 0.35, swirl: 0, wave: 0, pulse: 0, morph: 6 },
		color: { mode: 'index', palette: 'aurora' },
		render: { bg: '#05060b', transparent: false, trail: 0.35, size: 2, zoom: 1, quality: 'normal', auto: true },
	};

	// changing any of these needs the target points rebuilt
	const HEAVY_KEYS = ['shape', 'seed', 'params', 'count', 'mods', 'color'];

	function clone(obj) {
		return JSON.parse(JSON.stringify(obj));
	}

	function merge(dst, src) {
		for (const key in src) {
			const value = src[key];
			if (value && typeof value === 'object' && !Array.isArray(value)) {
				if (!dst[key] || typeof dst[key] !== 'object') dst[key] = {};
				merge(dst[key], value);
			} else {
				dst[key] = value;
			}
		}
		return dst;
	}

	function hexToRgb(hex) {
		const v = parseInt(hex.slice(1), 16);
		return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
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
		canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
		host.appendChild(canvas);
		const ctx = canvas.getContext('2d');
		const off = document.createElement('canvas');
		const octx = off.getContext('2d');

		const reduced = !opts.forceMotion && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const lut = new Uint32Array(PALETTE_SIZE * DEPTH_BUCKETS);

		let px, py, pz, tx, ty, tz, sp, pc;
		let cap = 0;
		let n = 0;
		let rw = 0;
		let rh = 0;
		let image = null;
		let buf = null;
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
			else if (mode === 'random') t = rnd();
			else t = i / n;
			return Math.max(0, Math.min(1, t)) * (PALETTE_SIZE - 1);
		}

		// palette x depth -> packed ABGR color, so the render loop does one lookup per particle
		function buildLut() {
			const stops = (PALETTES[s.color.palette] || PALETTES.aurora).map(hexToRgb);
			const segments = stops.length - 1;
			const transparent = s.render.transparent;
			for (let c = 0; c < PALETTE_SIZE; c++) {
				const pos = (c / (PALETTE_SIZE - 1)) * segments;
				const k = Math.min(segments - 1, Math.floor(pos));
				const u = pos - k;
				const lo = stops[k];
				const hi = stops[k + 1];
				for (let d = 0; d < DEPTH_BUCKETS; d++) {
					const light = MIN_LIGHT + ((1 - MIN_LIGHT) * d) / (DEPTH_BUCKETS - 1);
					const dim = transparent ? 1 : light;
					const alpha = transparent ? Math.round(255 * light) : 255;
					const red = ((lo[0] + (hi[0] - lo[0]) * u) * dim) | 0;
					const green = ((lo[1] + (hi[1] - lo[1]) * u) * dim) | 0;
					const blue = ((lo[2] + (hi[2] - lo[2]) * u) * dim) | 0;
					lut[(c << DEPTH_SHIFT) | d] = ((alpha << 24) | (blue << 16) | (green << 8) | red) >>> 0;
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
				shape.gen(i, n, rnd, s.params, o);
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
				pc[i] = colorIndex(mode, i, o, rnd);
			}
			buildLut();
		}

		function applyRender() {
			const cw = Math.max(1, host.clientWidth);
			const ch = Math.max(1, host.clientHeight);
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

		// one fused pass per frame: motion -> spring toward target -> project -> write pixel
		function render(dt) {
			const m = s.motion;
			const r = s.render;
			const sdt = dt * m.speed;
			time += sdt;
			yaw += m.spin * sdt;
			const cosY = Math.cos(yaw);
			const sinY = Math.sin(yaw);
			const cosP = Math.cos(m.tilt);
			const sinP = Math.sin(m.tilt);
			const a0 = 1 - Math.exp(-m.morph * dt);
			const scale = 1 + m.pulse * SIN[((time * PULSE_RATE * LUT_SCALE) | 0) & LUT_MASK];
			const swirl = m.swirl;
			const wave = m.wave;
			const cx = rw / 2;
			const cy = rh / 2;
			const S = Math.min(rw, rh) * BASE_SCALE * r.zoom;
			const size = Math.max(1, Math.round(r.size));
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
				const sx = (cx + x1 * f) | 0;
				const sy = (cy - y2 * f) | 0;

				let bucket = ((z2 * DEPTH_RANGE + 0.5) * DEPTH_BUCKETS) | 0;
				if (bucket < 0) bucket = 0;
				else if (bucket >= DEPTH_BUCKETS) bucket = DEPTH_BUCKETS - 1;
				const side = bucket >= NEAR_BUCKET ? size : Math.max(1, size - 1);
				if (sx < 0 || sy < 0 || sx > rw - side || sy > rh - side) continue;

				const color = lut[(pc[i] << DEPTH_SHIFT) | bucket];
				let at = sy * rw + sx;
				for (let row = 0; row < side; row++, at += rw) {
					for (let col = 0; col < side; col++) buf[at + col] = color;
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
			snap();
			render(0);
		}

		function set(patch) {
			const heavy = HEAVY_KEYS.some((key) => key in patch) || !!(patch.render && 'quality' in patch.render);
			merge(s, patch);
			if (patch.render) applyRender();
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

	return { mount, defineElement, shapes: SHAPES, defaults: DEFAULTS, palettes: PALETTES, merge, clone };
}