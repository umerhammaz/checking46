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
	const SHADE_SHIFT = 7;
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

	// hybrid lighting: octahedral normal cache + bitmask-gated spatial emitters + zero-eval RPN shader
	const MAX_EMITTERS = 16;
	const MAX_LFOS = 8;
	const OCT_SIZE = 48;
	const OCT_TEXELS = OCT_SIZE * OCT_SIZE;
	const DENS_N = 24;
	const DENS_CELLS = DENS_N * DENS_N * DENS_N;
	const LIGHT_EASE = 8;
	const FLAG_SPATIAL = 1;
	const FLAG_GOBO = 2;
	const FLAG_BLOOM = 4;
	const FLAG_EXPR_SPATIAL = 8;
	const FLAG_FOG = 16;
	const EMITTER_TYPES = ['dir', 'point', 'spot', 'strip', 'ring', 'scan'];
	const LIGHT_MOTIONS = ['static', 'orbit', 'lissajous', 'pendulum', 'helix', 'scan', 'drift', 'cursor'];
	const DIFFUSE_MODELS = ['wrap', 'lambert', 'oren', 'minnaert', 'toon'];
	const TONE_MAPS = ['aces', 'reinhard', 'linear', 'highkey', 'chiaroscuro', 'solarize'];
	const NORMAL_MODES = ['auto', 'density', 'radial', 'dome', 'cylindrical', 'planar'];
	const GOBO_TYPES = ['off', 'venetian', 'spokes', 'ripples', 'grid', 'moire', 'caustics'];
	const LFO_WAVES = ['sine', 'tri', 'saw', 'rsaw', 'square', 'flicker', 'heartbeat', 'lightning'];
	const LFO_TARGETS = ['exposure', 'yaw', 'rim', 'specular', 'sky', 'solarize', 'goboPhase', 'keyInt', 'keyEl', 'scanOff', 'allInt'];
	const EMITTER_DEFAULT = {
		type: 'dir',
		on: true,
		solo: false,
		az: 0.6,
		el: 0.5,
		x: 0.8,
		y: 0.8,
		z: 1.4,
		intensity: 1,
		wrap: 0.35,
		spec: 1,
		radius: 2.2,
		cone: 0.6,
		soft: 0.35,
		span: 0.8,
		thick: 0.18,
		motion: 'static',
		rate: 0.2,
		rateY: 0.35,
		amp: 0.45,
		ampY: 0.3,
		phase: 0,
	};
	const LFO_DEFAULT = { target: 'exposure', wave: 'sine', rate: 0.25, depth: 0.35, phase: 0 };
	const RPN_MAX_CHARS = 256;
	const RPN_MAX_OPS = 64;
	const RPN_STACK_SIZE = 16;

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
		light: {
			on: false,
			exposure: 1,
			yaw: 0,
			pitch: 0,
			speed: 1,
			paused: false,
			loopSec: 0,
			diffuse: 'wrap',
			roughness: 0.45,
			toonSteps: 4,
			toonSoft: 0.15,
			specPower: 14,
			specular: 0.45,
			aniso: 0,
			rim: 0.55,
			rimPower: 2.2,
			rimInvert: false,
			sss: 0,
			sky: 0.25,
			ground: 0.14,
			horizon: 0,
			fog: 0,
			fogInvert: false,
			normalMode: 'auto',
			normalJitter: 0,
			toneMap: 'aces',
			solarize: 0.72,
			bloomThresh: 0.92,
			bloomBoost: 0,
			gobo: { type: 'off', scale: 4, angle: 0, sharp: 0.5, speed: 0.35, phase: 0, strength: 0.7 },
			expr: '',
			rig: [
				{ type: 'dir', on: true, solo: false, az: 0.6, el: 0.5, x: 0.8, y: 0.8, z: 1.4, intensity: 1, wrap: 0.35, spec: 1, radius: 2.2, cone: 0.6, soft: 0.35, span: 0.8, thick: 0.18, motion: 'static', rate: 0.2, rateY: 0.35, amp: 0.45, ampY: 0.3, phase: 0 },
				{ type: 'dir', on: true, solo: false, az: -1.5, el: 0.35, x: -1.1, y: 0.3, z: 1.0, intensity: 0.35, wrap: 0.65, spec: 0.25, radius: 2.4, cone: 0.65, soft: 0.4, span: 0.8, thick: 0.18, motion: 'static', rate: 0.2, rateY: 0.35, amp: 0.3, ampY: 0.25, phase: 1.2 },
			],
			lfos: [],
		},
		render: { bg: '#000000', transparent: false, trail: 0.35, size: 2, zoom: 1, x: 0, y: 0, z: 0, smooth: true, style: 'soft', contrast: 1, gamma: 1, grain: 0, dof: 0, focus: 0, links: 0, quality: 'normal', auto: true },
	};

	const HEAVY_KEYS = ['shape', 'seed', 'params', 'formula', 'sdf', 'cloud', 'count'];
	const HEAVY_MODS = ['twist', 'noise', 'mirror', 'bend', 'taper', 'spherize', 'curl', 'radial', 'hollow', 'voxel'];
	const LUT_KEYS = ['bg', 'contrast', 'gamma'];

	function clone(obj) {
		return JSON.parse(JSON.stringify(obj));
	}

	function merge(dst, src) {
		if (!src || typeof src !== 'object') return dst;
		for (const key in src) {
			if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
			if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
			const value = src[key];
			if (Array.isArray(value)) {
				dst[key] = value.map((item) => (item && typeof item === 'object' ? merge({}, item) : item));
			} else if (value && typeof value === 'object') {
				if (!dst[key] || typeof dst[key] !== 'object' || Array.isArray(dst[key])) dst[key] = {};
				merge(dst[key], value);
			} else {
				dst[key] = value;
			}
		}
		return dst;
	}

	function fin(v, def, lo, hi) {
		const n = typeof v === 'number' ? v : Number(v);
		if (!isFinite(n)) return def;
		return n < lo ? lo : n > hi ? hi : n;
	}

	function pickEnum(v, list, def) {
		return list.includes(v) ? v : def;
	}

	function sanitizeEmitter(raw) {
		const r = raw && typeof raw === 'object' ? raw : {};
		return {
			type: pickEnum(r.type, EMITTER_TYPES, EMITTER_DEFAULT.type),
			on: r.on !== false,
			solo: !!r.solo,
			az: fin(r.az, EMITTER_DEFAULT.az, -TAU, TAU),
			el: fin(r.el, EMITTER_DEFAULT.el, -1, 1),
			x: fin(r.x, EMITTER_DEFAULT.x, -3, 3),
			y: fin(r.y, EMITTER_DEFAULT.y, -3, 3),
			z: fin(r.z, EMITTER_DEFAULT.z, -3, 3),
			intensity: fin(r.intensity, EMITTER_DEFAULT.intensity, -3, 4),
			wrap: fin(r.wrap, EMITTER_DEFAULT.wrap, 0, 1),
			spec: fin(r.spec, EMITTER_DEFAULT.spec, 0, 2),
			radius: fin(r.radius, EMITTER_DEFAULT.radius, 0.2, 6),
			cone: fin(r.cone, EMITTER_DEFAULT.cone, 0.08, 1.5),
			soft: fin(r.soft, EMITTER_DEFAULT.soft, 0.02, 1),
			span: fin(r.span, EMITTER_DEFAULT.span, 0.1, 2.5),
			thick: fin(r.thick, EMITTER_DEFAULT.thick, 0.02, 1.2),
			motion: pickEnum(r.motion, LIGHT_MOTIONS, EMITTER_DEFAULT.motion),
			rate: fin(r.rate, EMITTER_DEFAULT.rate, -4, 4),
			rateY: fin(r.rateY, EMITTER_DEFAULT.rateY, -4, 4),
			amp: fin(r.amp, EMITTER_DEFAULT.amp, 0, 3.14),
			ampY: fin(r.ampY, EMITTER_DEFAULT.ampY, 0, 1.5),
			phase: fin(r.phase, EMITTER_DEFAULT.phase, -TAU, TAU),
		};
	}

	function sanitizeLight(L, rawPatch) {
		if (rawPatch && typeof rawPatch === 'object' && 'mode' in rawPatch) {
			const mode = rawPatch.mode;
			L.on = mode !== 'off';
			const az = fin(rawPatch.angle, 0.6, -TAU, TAU);
			const el = fin(rawPatch.height, 0.5, -1, 1);
			const str = fin(rawPatch.strength, 1, 0, 4);
			const amb = fin(rawPatch.ambient, 0.25, 0, 1);
			const spd = fin(rawPatch.speed, 0.5, -6, 6) / TAU;
			const mot = mode === 'dynamic' ? 'orbit' : mode === 'cursor' ? 'cursor' : 'static';
			L.sky = amb;
			L.ground = amb * 0.65;
			if ('rim' in rawPatch) L.rim = fin(rawPatch.rim, 0.55, 0, 3);
			if ('specular' in rawPatch) L.specular = fin(rawPatch.specular, 0.45, 0, 3);
			L.rig = [
				sanitizeEmitter({ type: 'dir', az, el, intensity: str, wrap: 0.35, spec: 1, motion: mot, rate: spd, ampY: 0.22 }),
				sanitizeEmitter({ type: 'dir', az: az - 2.1, el: Math.max(-1, el - 0.1), intensity: str * 0.32, wrap: 0.65, spec: 0.25, motion: mot, rate: spd, ampY: 0.15 }),
			];
			delete L.mode;
			delete L.angle;
			delete L.height;
			delete L.strength;
			delete L.ambient;
		}
		L.on = !!L.on;
		L.exposure = fin(L.exposure, 1, 0.1, 3);
		L.yaw = fin(L.yaw, 0, -TAU, TAU);
		L.pitch = fin(L.pitch, 0, -1.5, 1.5);
		L.speed = fin(L.speed, 1, 0, 4);
		L.paused = !!L.paused;
		L.loopSec = fin(L.loopSec, 0, 0, 30);
		L.diffuse = pickEnum(L.diffuse, DIFFUSE_MODELS, 'wrap');
		L.roughness = fin(L.roughness, 0.45, 0, 1);
		L.toonSteps = Math.round(fin(L.toonSteps, 4, 2, 12));
		L.toonSoft = fin(L.toonSoft, 0.15, 0.01, 0.5);
		L.specPower = fin(L.specPower, 14, 2, 96);
		L.specular = fin(L.specular, 0.45, 0, 3);
		L.aniso = fin(L.aniso, 0, -0.9, 0.9);
		L.rim = fin(L.rim, 0.55, 0, 3);
		L.rimPower = fin(L.rimPower, 2.2, 0.5, 8);
		L.rimInvert = !!L.rimInvert;
		L.sss = fin(L.sss, 0, 0, 2);
		L.sky = fin(L.sky, 0.25, 0, 1.5);
		L.ground = fin(L.ground, 0.14, 0, 1.5);
		L.horizon = fin(L.horizon, 0, -1.5, 1.5);
		L.fog = fin(L.fog, 0, 0, 1.5);
		L.fogInvert = !!L.fogInvert;
		L.normalMode = pickEnum(L.normalMode, NORMAL_MODES, 'auto');
		L.normalJitter = fin(L.normalJitter, 0, 0, 1);
		L.toneMap = pickEnum(L.toneMap, TONE_MAPS, 'aces');
		L.solarize = fin(L.solarize, 0.72, 0.1, 0.98);
		L.bloomThresh = fin(L.bloomThresh, 0.92, 0.2, 2.5);
		L.bloomBoost = fin(L.bloomBoost, 0, 0, 2);
		const g = L.gobo && typeof L.gobo === 'object' ? L.gobo : {};
		L.gobo = {
			type: pickEnum(g.type, GOBO_TYPES, 'off'),
			scale: fin(g.scale, 4, 0.5, 24),
			angle: fin(g.angle, 0, -TAU, TAU),
			sharp: fin(g.sharp, 0.5, 0.05, 1),
			speed: fin(g.speed, 0.35, -3, 3),
			phase: fin(g.phase, 0, -TAU, TAU),
			strength: fin(g.strength, 0.7, 0, 1),
		};
		L.expr = typeof L.expr === 'string' ? L.expr.slice(0, RPN_MAX_CHARS) : '';
		const rawRig = Array.isArray(L.rig) && L.rig.length ? L.rig : DEFAULTS.light.rig;
		L.rig = rawRig.slice(0, MAX_EMITTERS).map(sanitizeEmitter);
		const rawLfos = Array.isArray(L.lfos) ? L.lfos : [];
		L.lfos = rawLfos.slice(0, MAX_LFOS).map((l) => {
			const o = l && typeof l === 'object' ? l : {};
			return {
				target: pickEnum(o.target, LFO_TARGETS, LFO_DEFAULT.target),
				wave: pickEnum(o.wave, LFO_WAVES, LFO_DEFAULT.wave),
				rate: fin(o.rate, LFO_DEFAULT.rate, 0, 8),
				depth: fin(o.depth, LFO_DEFAULT.depth, -2, 2),
				phase: fin(o.phase, LFO_DEFAULT.phase, -1, 1),
			};
		});
		return L;
	}

	/*LIGHT_RPN_START*/
	const RPN_VARS = { x: 1, y: 2, z: 3, nx: 4, ny: 5, nz: 6, d: 7, t: 8, lit: 9, i: 10, n: 11 };
	const RPN_FUNCS = {
		sin: [20, 1], cos: [21, 1], abs: [22, 1], sqrt: [23, 1], floor: [24, 1], fract: [25, 1],
		pow: [26, 2], min: [27, 2], max: [28, 2],
		clamp: [29, 3], mix: [30, 3], smoothstep: [31, 3], noise: [32, 3],
	};
	const RPN_OPS = { '+': [40, 1], '-': [41, 1], '*': [42, 2], '/': [43, 2], '%': [44, 2], neg: [45, 3] };

	function compileRpn(src) {
		const text = String(src || '').trim();
		if (!text) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: '' };
		if (text.length > RPN_MAX_CHARS) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Max ' + RPN_MAX_CHARS + ' chars' };
		const ops = [];
		const vals = [];
		const stack = [];
		const arityStack = [];
		let spatial = false;
		let usesTime = false;
		let expectVal = true;
		let idx = 0;

		const emit = (code, val) => {
			ops.push(code);
			vals.push(val || 0);
		};

		while (idx < text.length) {
			const ch = text[idx];
			if (ch <= ' ') {
				idx++;
				continue;
			}
			if ((ch >= '0' && ch <= '9') || ch === '.') {
				let end = idx;
				while (end < text.length && ((text[end] >= '0' && text[end] <= '9') || text[end] === '.')) end++;
				const num = parseFloat(text.slice(idx, end));
				if (!isFinite(num)) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Bad number' };
				emit(0, num);
				idx = end;
				expectVal = false;
				continue;
			}
			if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
				let end = idx;
				while (end < text.length && /\w/.test(text[end])) end++;
				const id = text.slice(idx, end);
				idx = end;
				if (id === 'PI') {
					emit(0, Math.PI);
					expectVal = false;
				} else if (id === 'TAU') {
					emit(0, TAU);
					expectVal = false;
				} else if (id in RPN_VARS) {
					const code = RPN_VARS[id];
					if (code <= 3 || code === 7 || code >= 10) spatial = true;
					if (code === 8) usesTime = true;
					emit(code, 0);
					expectVal = false;
				} else if (id in RPN_FUNCS) {
					stack.push({ fn: id, code: RPN_FUNCS[id][0], arity: RPN_FUNCS[id][1] });
					expectVal = true;
				} else {
					return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Unknown: ' + id };
				}
				continue;
			}
			if (ch === '(') {
				stack.push({ lp: true });
				arityStack.push(1);
				idx++;
				expectVal = true;
				continue;
			}
			if (ch === ',') {
				while (stack.length && !stack[stack.length - 1].lp) {
					const top = stack.pop();
					emit(top.code, 0);
				}
				if (!stack.length) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Misplaced comma' };
				arityStack[arityStack.length - 1]++;
				idx++;
				expectVal = true;
				continue;
			}
			if (ch === ')') {
				while (stack.length && !stack[stack.length - 1].lp) {
					const top = stack.pop();
					emit(top.code, 0);
				}
				if (!stack.length) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Unmatched )' };
				stack.pop();
				const args = arityStack.pop();
				if (stack.length && stack[stack.length - 1].fn) {
					const fn = stack.pop();
					if (args !== fn.arity) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: fn.fn + ' needs ' + fn.arity + ' args' };
					emit(fn.code, 0);
				}
				idx++;
				expectVal = false;
				continue;
			}
			if (ch in RPN_OPS) {
				const key = ch === '-' && expectVal ? 'neg' : ch;
				const [code, prec] = RPN_OPS[key];
				while (stack.length && stack[stack.length - 1].op) {
					const top = stack[stack.length - 1];
					if ((key !== 'neg' && top.prec >= prec) || top.prec > prec) {
						stack.pop();
						emit(top.code, 0);
					} else break;
				}
				stack.push({ op: true, code, prec });
				idx++;
				expectVal = true;
				continue;
			}
			return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Bad char: ' + ch };
		}
		while (stack.length) {
			const top = stack.pop();
			if (top.lp) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Unmatched (' };
			emit(top.code, 0);
		}
		if (ops.length > RPN_MAX_OPS) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Max ' + RPN_MAX_OPS + ' ops' };
		let depth = 0;
		for (let k = 0; k < ops.length; k++) {
			const c = ops[k];
			if (c <= 11) depth++;
			else if (c >= 26 && c <= 28) depth -= 1;
			else if (c >= 29 && c <= 32) depth -= 2;
			else if (c >= 40 && c <= 44) depth -= 1;
			if (depth < 1 || depth >= RPN_STACK_SIZE) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Stack error' };
		}
		if (depth !== 1) return { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: 'Incomplete expr' };
		return { ops: new Int16Array(ops), vals: new Float32Array(vals), len: ops.length, spatial, usesTime, err: '' };
	}

	function evalRpn(prog, st, x, y, z, nx, ny, nz, d, t, lit, idx, count) {
		const ops = prog.ops;
		const vals = prog.vals;
		const len = prog.len;
		let sp = 0;
		for (let k = 0; k < len; k++) {
			const c = ops[k];
			if (c === 0) st[sp++] = vals[k];
			else if (c === 1) st[sp++] = x;
			else if (c === 2) st[sp++] = y;
			else if (c === 3) st[sp++] = z;
			else if (c === 4) st[sp++] = nx;
			else if (c === 5) st[sp++] = ny;
			else if (c === 6) st[sp++] = nz;
			else if (c === 7) st[sp++] = d;
			else if (c === 8) st[sp++] = t;
			else if (c === 9) st[sp++] = lit;
			else if (c === 10) st[sp++] = idx;
			else if (c === 11) st[sp++] = count;
			else if (c === 20) st[sp - 1] = Math.sin(st[sp - 1]);
			else if (c === 21) st[sp - 1] = Math.cos(st[sp - 1]);
			else if (c === 22) st[sp - 1] = Math.abs(st[sp - 1]);
			else if (c === 23) st[sp - 1] = Math.sqrt(Math.max(0, st[sp - 1]));
			else if (c === 24) st[sp - 1] = Math.floor(st[sp - 1]);
			else if (c === 25) st[sp - 1] = st[sp - 1] - Math.floor(st[sp - 1]);
			else if (c === 26) {
				const b = st[--sp];
				st[sp - 1] = Math.pow(Math.abs(st[sp - 1]), b < -12 ? -12 : b > 12 ? 12 : b);
			} else if (c === 27) {
				const b = st[--sp];
				if (b < st[sp - 1]) st[sp - 1] = b;
			} else if (c === 28) {
				const b = st[--sp];
				if (b > st[sp - 1]) st[sp - 1] = b;
			} else if (c === 29) {
				const hi = st[--sp];
				const lo = st[--sp];
				const v = st[sp - 1];
				st[sp - 1] = v < lo ? lo : v > hi ? hi : v;
			} else if (c === 30) {
				const f = st[--sp];
				const b = st[--sp];
				st[sp - 1] += (b - st[sp - 1]) * f;
			} else if (c === 31) {
				const v = st[--sp];
				const e1 = st[--sp];
				const e0 = st[sp - 1];
				const u = Math.max(0, Math.min(1, (v - e0) / (e1 - e0 || 1)));
				st[sp - 1] = u * u * (3 - 2 * u);
			} else if (c === 32) {
				const nz0 = st[--sp];
				const ny0 = st[--sp];
				const nx0 = st[sp - 1];
				const s = Math.sin(nx0 * 3.1 + Math.cos(ny0 * 2.7)) * Math.cos(nz0 * 3.3 + Math.sin(nx0 * 1.9));
				st[sp - 1] = s * 0.5 + 0.5;
			} else if (c === 40) st[sp - 2] += st[--sp];
			else if (c === 41) st[sp - 2] -= st[--sp];
			else if (c === 42) st[sp - 2] *= st[--sp];
			else if (c === 43) {
				const b = st[--sp];
				st[sp - 1] = Math.abs(b) > 1e-5 ? st[sp - 1] / b : 0;
			} else if (c === 44) {
				const b = st[--sp];
				st[sp - 1] = Math.abs(b) > 1e-5 ? st[sp - 1] % b : 0;
			} else if (c === 45) st[sp - 1] = -st[sp - 1];
		}
		const res = st[0];
		return isFinite(res) ? res : 0;
	}
	/*LIGHT_RPN_END*/

	function evalDiffuse(ndotl, ndotv, wrap, model, rough, toonSteps, toonSoft) {
		if (model === 'lambert') return ndotl > 0 ? ndotl : 0;
		const w = wrap > 0 ? wrap : 0;
		const base = Math.max(0, (ndotl + w) / (1 + w));
		if (model === 'wrap') return base;
		if (model === 'oren') {
			const r2 = rough * rough;
			const A = 1 - (0.5 * r2) / (r2 + 0.33);
			const B = (0.45 * r2) / (r2 + 0.09);
			const sinL = Math.sqrt(Math.max(0, 1 - ndotl * ndotl));
			const sinV = Math.sqrt(Math.max(0, 1 - ndotv * ndotv));
			const tanMin = Math.min(sinL / Math.max(0.15, Math.abs(ndotl)), sinV / Math.max(0.15, Math.abs(ndotv)));
			return base * (A + B * Math.max(0, sinL * sinV) * tanMin);
		}
		if (model === 'minnaert') {
			const k = 0.35 + rough * 1.4;
			return Math.pow(base, k) * Math.pow(Math.max(0.05, Math.abs(ndotv)), 1 - k);
		}
		if (model === 'toon') {
			const scaled = base * toonSteps;
			const band = Math.floor(scaled);
			const frac = scaled - band;
			const soft = Math.max(0.01, toonSoft);
			const edge = Math.max(0, Math.min(1, (frac - (1 - soft)) / soft));
			return Math.min(1, (band + edge * edge * (3 - 2 * edge)) / toonSteps);
		}
		return base;
	}

	function evalToneMap(lit, mode, solarize) {
		const v = lit > 0 ? lit : 0;
		if (mode === 'linear') return v > 1 ? 1 : v;
		if (mode === 'reinhard') return v / (1 + v);
		if (mode === 'aces') {
			const out = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
			return out < 0 ? 0 : out > 1 ? 1 : out;
		}
		if (mode === 'highkey') return Math.pow(Math.min(1, v * 1.18), 0.72);
		if (mode === 'chiaroscuro') {
			const c = Math.max(0, Math.min(1, (v - 0.14) * 1.55));
			return c * c * (3 - 2 * c);
		}
		if (mode === 'solarize') {
			const m = v / (1 + v * 0.45);
			const out = m > solarize ? Math.max(0.04, solarize - (m - solarize) * 1.85) : m;
			return out < 0 ? 0 : out > 1 ? 1 : out;
		}
		return v > 1 ? 1 : v;
	}

	function evalLfoWave(wave, phi) {
		const p = ((phi % 1) + 1) % 1;
		if (wave === 'sine') return Math.sin(p * TAU);
		if (wave === 'tri') return 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);
		if (wave === 'saw') return p * 2 - 1;
		if (wave === 'rsaw') return 1 - p * 2;
		if (wave === 'square') return p < 0.5 ? 1 : -1;
		if (wave === 'flicker') return Math.sin(p * TAU * 3) * 0.45 + Math.sin(p * TAU * 7 + 1.1) * 0.35 + Math.cos(p * TAU * 13 + 2.4) * 0.2;
		if (wave === 'heartbeat') {
			const b1 = Math.exp(-Math.pow((p - 0.16) / 0.055, 2));
			const b2 = Math.exp(-Math.pow((p - 0.33) / 0.045, 2)) * 0.75;
			return (b1 + b2) * 2 - 1;
		}
		if (wave === 'lightning') {
			const s1 = p > 0.12 && p < 0.24 ? Math.exp(-(p - 0.12) * 32) : 0;
			const s2 = p > 0.58 && p < 0.68 ? Math.exp(-(p - 0.58) * 38) * 0.85 : 0;
			const s3 = p > 0.63 && p < 0.72 ? Math.exp(-(p - 0.63) * 42) : 0;
			return Math.max(s1, s2, s3) * 2 - 1;
		}
		return 0;
	}

	function evalGobo(x, y, z, g, gCos, gSin, phase) {
		const u = x * gCos - y * gSin;
		const v = x * gSin + y * gCos;
		const s = g.scale;
		let raw = 0.5;
		if (g.type === 'venetian') raw = Math.sin(u * s * Math.PI + phase) * 0.5 + 0.5;
		else if (g.type === 'spokes') raw = Math.sin(Math.atan2(v, u) * Math.round(s) + phase) * 0.5 + 0.5;
		else if (g.type === 'ripples') raw = Math.sin(Math.hypot(u, v) * s * Math.PI - phase) * 0.5 + 0.5;
		else if (g.type === 'grid') raw = Math.max(Math.sin(u * s * Math.PI + phase), Math.sin(v * s * Math.PI + phase)) * 0.5 + 0.5;
		else if (g.type === 'moire') raw = (Math.sin(u * s * 3.1 + phase) * Math.cos(v * s * 2.9 - phase * 0.7) + Math.sin((u + v) * s * 2.2)) * 0.25 + 0.5;
		else if (g.type === 'caustics') {
			const w1 = Math.sin(u * s * 2.1 + Math.cos(v * s * 1.9 + phase));
			const w2 = Math.cos(v * s * 2.3 - Math.sin((u + z) * s * 1.7 - phase * 0.8));
			raw = Math.pow(Math.max(0, 1 - Math.abs(w1 + w2) * 0.65), 2);
		}
		const edge = 0.5 - g.sharp * 0.46;
		const t = Math.max(0, Math.min(1, (raw - edge) / Math.max(0.02, 1 - edge * 2)));
		return t * t * (3 - 2 * t);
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
		sanitizeLight(s.light, userPreset && userPreset.light);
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
		const octNx = new Float32Array(OCT_TEXELS);
		const octNy = new Float32Array(OCT_TEXELS);
		const octNz = new Float32Array(OCT_TEXELS);
		const octHdr = new Float32Array(OCT_TEXELS);
		const octTone = new Float32Array(OCT_TEXELS);
		const octBloom = new Float32Array(OCT_TEXELS);
		const octPreview = new Uint8Array(OCT_TEXELS);
		for (let j = 0; j < OCT_SIZE; j++) {
			const v = ((j + 0.5) / OCT_SIZE) * 2 - 1;
			for (let i = 0; i < OCT_SIZE; i++) {
				const u = ((i + 0.5) / OCT_SIZE) * 2 - 1;
				let nz = 1 - Math.abs(u) - Math.abs(v);
				let nx = u;
				let ny = v;
				if (nz < 0) {
					nx = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1);
					ny = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1);
				}
				const invL = 1 / (Math.hypot(nx, ny, nz) || 1);
				const idx = j * OCT_SIZE + i;
				octNx[idx] = nx * invL;
				octNy[idx] = ny * invL;
				octNz[idx] = nz * invL;
			}
		}
		const dirType = new Uint8Array(MAX_EMITTERS);
		const dirX = new Float32Array(MAX_EMITTERS);
		const dirY = new Float32Array(MAX_EMITTERS);
		const dirZ = new Float32Array(MAX_EMITTERS);
		const dirInt = new Float32Array(MAX_EMITTERS);
		const dirWrap = new Float32Array(MAX_EMITTERS);
		const dirSpec = new Float32Array(MAX_EMITTERS);
		const dirSpan = new Float32Array(MAX_EMITTERS);
		const spType = new Uint8Array(MAX_EMITTERS);
		const spX = new Float32Array(MAX_EMITTERS);
		const spY = new Float32Array(MAX_EMITTERS);
		const spZ = new Float32Array(MAX_EMITTERS);
		const spDx = new Float32Array(MAX_EMITTERS);
		const spDy = new Float32Array(MAX_EMITTERS);
		const spDz = new Float32Array(MAX_EMITTERS);
		const spInt = new Float32Array(MAX_EMITTERS);
		const spWrap = new Float32Array(MAX_EMITTERS);
		const spSpec = new Float32Array(MAX_EMITTERS);
		const spRad = new Float32Array(MAX_EMITTERS);
		const spConeIn = new Float32Array(MAX_EMITTERS);
		const spConeOut = new Float32Array(MAX_EMITTERS);
		const spThick = new Float32Array(MAX_EMITTERS);
		const rpnStack = new Float32Array(RPN_STACK_SIZE);
		const linkX = new Float32Array(LINK_SAMPLE);
		const linkY = new Float32Array(LINK_SAMPLE);
		const cursor = { x: 0, y: 0, gx: 0, gy: 0 };
		const lastBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0, cx: 0, cy: 0, w: 0, h: 0, empty: true };

		let px, py, pz, tx, ty, tz, sp, pc, normX, normY, normZ;
		let densA = null;
		let densB = null;
		let cap = 0;
		let n = 0;
		let rw = 0;
		let rh = 0;
		let image = null;
		let buf = null;
		let ink = false;
		let bgCss = '#000000';
		let lightFlags = 0;
		let dirCount = 0;
		let spCount = 0;
		let octDirty = true;
		let rpnCompiled = { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: '' };
		let rpnSource = null;
		let goboCos = 1;
		let goboSin = 0;
		let goboPhaseNow = 0;
		let effExposure = 1;
		let effSolarize = 0.72;
		let lightHandles = [];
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
		let lightTime = 0;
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

		function computeNormals() {
			if (!n) return;
			let minX = Infinity, maxX = -Infinity;
			let minY = Infinity, maxY = -Infinity;
			let minZ = Infinity, maxZ = -Infinity;
			for (let i = 0; i < n; i++) {
				if (tx[i] < minX) minX = tx[i];
				if (tx[i] > maxX) maxX = tx[i];
				if (ty[i] < minY) minY = ty[i];
				if (ty[i] > maxY) maxY = ty[i];
				if (tz[i] < minZ) minZ = tz[i];
				if (tz[i] > maxZ) maxZ = tz[i];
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
			const mode = s.light.normalMode || 'auto';
			const useDensity = mode === 'density' || (mode === 'auto' && !flatZ && !flatY);

			if (useDensity) {
				if (!densA) {
					densA = new Float32Array(DENS_CELLS);
					densB = new Float32Array(DENS_CELLS);
				}
				densA.fill(0);
				const span = maxSpan * 1.15;
				const invSpan = (DENS_N - 3) / span;
				const half = span * 0.5;
				const ox0 = cx - half;
				const oy0 = cy - half;
				const oz0 = cz - half;
				const strideZ = DENS_N * DENS_N;
				for (let i = 0; i < n; i++) {
					const gx = Math.max(1, Math.min(DENS_N - 2, ((tx[i] - ox0) * invSpan + 1) | 0));
					const gy = Math.max(1, Math.min(DENS_N - 2, ((ty[i] - oy0) * invSpan + 1) | 0));
					const gz = Math.max(1, Math.min(DENS_N - 2, ((tz[i] - oz0) * invSpan + 1) | 0));
					densA[gz * strideZ + gy * DENS_N + gx] += 1;
				}
				// separable 3-tap blur bridges inter-particle gaps
				for (let z = 1; z < DENS_N - 1; z++) {
					const zo = z * strideZ;
					for (let y = 1; y < DENS_N - 1; y++) {
						const row = zo + y * DENS_N;
						for (let x = 1; x < DENS_N - 1; x++) {
							densB[row + x] = densA[row + x - 1] + densA[row + x] * 2 + densA[row + x + 1];
						}
					}
				}
				for (let z = 1; z < DENS_N - 1; z++) {
					const zo = z * strideZ;
					for (let y = 1; y < DENS_N - 1; y++) {
						const row = zo + y * DENS_N;
						for (let x = 1; x < DENS_N - 1; x++) {
							densA[row + x] = densB[row + x - DENS_N] + densB[row + x] * 2 + densB[row + x + DENS_N];
						}
					}
				}
				for (let z = 1; z < DENS_N - 1; z++) {
					const zo = z * strideZ;
					for (let y = 1; y < DENS_N - 1; y++) {
						const row = zo + y * DENS_N;
						for (let x = 1; x < DENS_N - 1; x++) {
							densB[row + x] = densA[row + x - strideZ] + densA[row + x] * 2 + densA[row + x + strideZ];
						}
					}
				}
				for (let i = 0; i < n; i++) {
					const gx = Math.max(1, Math.min(DENS_N - 2, ((tx[i] - ox0) * invSpan + 1) | 0));
					const gy = Math.max(1, Math.min(DENS_N - 2, ((ty[i] - oy0) * invSpan + 1) | 0));
					const gz = Math.max(1, Math.min(DENS_N - 2, ((tz[i] - oz0) * invSpan + 1) | 0));
					const cell = gz * strideZ + gy * DENS_N + gx;
					let nx = densB[cell - 1] - densB[cell + 1];
					let ny = densB[cell - DENS_N] - densB[cell + DENS_N];
					let nz = densB[cell - strideZ] - densB[cell + strideZ];
					let len = Math.hypot(nx, ny, nz);
					if (len < 1e-4) {
						nx = tx[i] - cx;
						ny = ty[i] - cy;
						nz = tz[i] - cz;
						len = Math.hypot(nx, ny, nz);
					}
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
			} else {
				for (let i = 0; i < n; i++) {
					let nx = tx[i] - cx;
					let ny = ty[i] - cy;
					let nz = tz[i] - cz;
					if (mode === 'planar') {
						nx = 0;
						ny = 0;
						nz = 1;
					} else if (mode === 'cylindrical') {
						ny = 0;
					} else if (mode === 'dome' || (mode === 'auto' && (flatZ || flatY))) {
						if (flatZ || mode === 'dome') {
							const r2 = (nx * nx + ny * ny) / (maxSpan * maxSpan * 0.25 + NORMAL_EPS);
							nz += Math.max(DOME_MIN_LIFT, DOME_LIFT * (1 - r2 * DOME_CURVE)) * maxSpan * 0.5;
						} else if (flatY) {
							const r2 = (nx * nx + nz * nz) / (maxSpan * maxSpan * 0.25 + NORMAL_EPS);
							ny += Math.max(DOME_MIN_LIFT, DOME_LIFT * (1 - r2 * DOME_CURVE)) * maxSpan * 0.5;
						}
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
			}

			const jitter = s.light.normalJitter || 0;
			if (jitter > 0.001) {
				const jRnd = mulberry32(s.seed ^ 0x51a7);
				for (let i = 0; i < n; i++) {
					const nx = normX[i] + (jRnd() * 2 - 1) * jitter;
					const ny = normY[i] + (jRnd() * 2 - 1) * jitter;
					const nz = normZ[i] + (jRnd() * 2 - 1) * jitter;
					const len = Math.hypot(nx, ny, nz) || 1;
					normX[i] = nx / len;
					normY[i] = ny / len;
					normZ[i] = nz / len;
				}
			}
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
			}
			computeNormals();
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

		function syncRate(rate, loopSec) {
			if (!loopSec || Math.abs(rate) < 1e-4) return rate;
			const cycles = Math.max(1, Math.round(Math.abs(rate) * loopSec));
			return (rate < 0 ? -cycles : cycles) / loopSec;
		}

		function updateLights(dt) {
			const L = s.light;
			if (!L.on) {
				lightFlags = 0;
				dirCount = 0;
				spCount = 0;
				lightHandles = [];
				return;
			}
			if (!L.paused && !reduced) lightTime += dt * L.speed;
			if (rpnSource !== L.expr) {
				rpnSource = L.expr;
				rpnCompiled = typeof compileRpn === 'function' ? compileRpn(L.expr) : { ops: null, vals: null, len: 0, spatial: false, usesTime: false, err: '' };
				octDirty = true;
			}

			const lfoMod = { exposure: 0, yaw: 0, rim: 0, specular: 0, sky: 0, solarize: 0, goboPhase: 0, keyInt: 0, keyEl: 0, scanOff: 0, allInt: 0 };
			const hasLfo = L.lfos.length > 0;
			for (let i = 0; i < L.lfos.length; i++) {
				const lfo = L.lfos[i];
				const r = syncRate(lfo.rate, L.loopSec);
				lfoMod[lfo.target] += evalLfoWave(lfo.wave, lightTime * r + lfo.phase) * lfo.depth;
			}

			const hasCursor = L.rig.some((e) => e.on && e.motion === 'cursor');
			if (hasCursor) {
				const ease = 1 - Math.exp(-LIGHT_EASE * Math.max(dt, 1 / 120));
				cursor.x += (cursor.gx - cursor.x) * ease;
				cursor.y += (cursor.gy - cursor.y) * ease;
			}

			const rigYaw = L.yaw + lfoMod.yaw;
			const rigPitch = L.pitch;
			const hasSolo = L.rig.some((e) => e.solo && e.on);
			let animated = hasLfo || hasCursor || (rpnCompiled.ops && rpnCompiled.usesTime);

			dirCount = 0;
			spCount = 0;
			lightHandles = [];

			for (let i = 0; i < L.rig.length; i++) {
				const e = L.rig[i];
				const active = e.on && (!hasSolo || e.solo);
				let az = e.az + rigYaw;
				let el = (e.el + (i === 0 ? lfoMod.keyEl : 0)) * HALF_PI + rigPitch;
				let px0 = e.x;
				let py0 = e.y;
				let pz0 = e.z;
				const r1 = syncRate(e.rate, L.loopSec);
				const r2 = syncRate(e.rateY, L.loopSec);
				const ph1 = lightTime * r1 * TAU + e.phase;
				const ph2 = lightTime * r2 * TAU + e.phase * 1.7;

				if (e.motion !== 'static') animated = true;
				if (e.motion === 'orbit') {
					az += ph1;
					el += Math.sin(ph2) * e.ampY;
				} else if (e.motion === 'lissajous') {
					az += Math.sin(ph1) * e.amp;
					el += Math.sin(ph2) * e.ampY;
					px0 += Math.sin(ph1) * e.amp * 0.8;
					py0 += Math.sin(ph2) * e.ampY * 0.8;
				} else if (e.motion === 'pendulum') {
					az += Math.sin(ph1) * e.amp;
				} else if (e.motion === 'helix') {
					az += ph1;
					el += Math.cos(ph2) * e.ampY;
					py0 += Math.sin(ph2) * e.ampY;
				} else if (e.motion === 'scan') {
					const ping = 1 - 2 * Math.abs((((lightTime * r1 + e.phase / TAU) % 1) + 1) % 1 - 0.5);
					px0 = (ping * 2 - 1) * (0.9 + e.amp * 0.4);
				} else if (e.motion === 'drift') {
					az += (Math.sin(ph1) * 0.6 + Math.cos(ph2 * 1.3) * 0.4) * e.amp;
					el += (Math.cos(ph1 * 0.8) * 0.6 + Math.sin(ph2) * 0.4) * e.ampY;
					px0 += Math.sin(ph1) * e.amp * 0.6;
					py0 += Math.cos(ph2) * e.ampY * 0.6;
				} else if (e.motion === 'cursor') {
					az = cursor.x * Math.PI * 0.85;
					el = -cursor.y * HALF_PI * 0.85;
					px0 = cursor.x * 1.35;
					py0 = -cursor.y * 1.35;
				}

				const ce = Math.cos(el);
				const lx = Math.sin(az) * ce;
				const ly = Math.sin(el);
				const lz = Math.cos(az) * ce;
				const inten = e.intensity + lfoMod.allInt + (i === 0 ? lfoMod.keyInt : 0);

				lightHandles.push({
					idx: i,
					type: e.type,
					active,
					az,
					el: el / HALF_PI,
					lx,
					ly,
					lz,
					x: px0,
					y: py0,
					intensity: inten,
					cone: e.cone,
				});
				if (!active || Math.abs(inten) < 1e-4) continue;

				if (e.type === 'dir' || e.type === 'strip' || e.type === 'ring') {
					dirType[dirCount] = e.type === 'dir' ? 0 : e.type === 'strip' ? 1 : 2;
					dirX[dirCount] = lx;
					dirY[dirCount] = ly;
					dirZ[dirCount] = lz;
					dirInt[dirCount] = inten;
					dirWrap[dirCount] = e.wrap;
					dirSpec[dirCount] = e.spec;
					dirSpan[dirCount] = e.span;
					dirCount++;
				} else {
					spType[spCount] = e.type === 'point' ? 0 : e.type === 'spot' ? 1 : 2;
					if (e.type === 'scan') {
						spX[spCount] = px0 + lfoMod.scanOff;
						spDx[spCount] = lx;
						spDy[spCount] = ly;
						spDz[spCount] = lz;
						spThick[spCount] = e.thick;
					} else {
						if (e.motion === 'orbit' || e.motion === 'helix') {
							const rOrb = Math.hypot(e.x, e.z) || 1.4;
							spX[spCount] = Math.sin(az) * rOrb;
							spZ[spCount] = Math.cos(az) * rOrb;
							spY[spCount] = py0;
						} else {
							spX[spCount] = px0;
							spY[spCount] = py0;
							spZ[spCount] = pz0;
						}
						const invAim = 1 / (Math.hypot(spX[spCount], spY[spCount], spZ[spCount]) || 1);
						spDx[spCount] = -spX[spCount] * invAim;
						spDy[spCount] = -spY[spCount] * invAim;
						spDz[spCount] = -spZ[spCount] * invAim;
						spRad[spCount] = e.radius;
						spConeIn[spCount] = Math.cos(Math.max(0.02, e.cone * (1 - e.soft * 0.85)));
						spConeOut[spCount] = Math.cos(e.cone);
					}
					spInt[spCount] = inten;
					spWrap[spCount] = e.wrap;
					spSpec[spCount] = e.spec;
					spCount++;
				}
			}

			effExposure = Math.max(0.05, L.exposure + lfoMod.exposure);
			effSolarize = Math.max(0.1, Math.min(0.98, L.solarize + lfoMod.solarize));
			const hasGobo = L.gobo.type !== 'off' && L.gobo.strength > 0.005;
			if (hasGobo) {
				goboCos = Math.cos(L.gobo.angle);
				goboSin = Math.sin(L.gobo.angle);
				goboPhaseNow = L.gobo.phase + lfoMod.goboPhase + lightTime * syncRate(L.gobo.speed, L.loopSec) * TAU;
			}

			lightFlags =
				(spCount > 0 ? FLAG_SPATIAL : 0) |
				(hasGobo ? FLAG_GOBO : 0) |
				(L.bloomBoost > 0.005 ? FLAG_BLOOM : 0) |
				(rpnCompiled.ops && rpnCompiled.spatial ? FLAG_EXPR_SPATIAL : 0) |
				(L.fog > 0.005 ? FLAG_FOG : 0);

			if (octDirty || animated) {
				const sky = Math.max(0, L.sky + lfoMod.sky);
				const gnd = Math.max(0, L.ground);
				const hCos = Math.cos(L.horizon);
				const hSin = Math.sin(L.horizon);
				const rimAmt = Math.max(0, L.rim + lfoMod.rim);
				const rimPow = L.rimPower;
				const rimSign = L.rimInvert ? -1 : 1;
				const specMul = Math.max(0, L.specular + lfoMod.specular);
				const specPow = L.specPower;
				const aniso = L.aniso;
				const sss = L.sss;
				const diffModel = L.diffuse;
				const rough = L.roughness;
				const tSteps = L.toonSteps;
				const tSoft = L.toonSoft;
				const toneMode = L.toneMap;
				const bThresh = L.bloomThresh;
				const bBoost = L.bloomBoost;
				const useRpnOct = !!(rpnCompiled.ops && !rpnCompiled.spatial);
				const canFastTone = (lightFlags & (FLAG_SPATIAL | FLAG_GOBO | FLAG_EXPR_SPATIAL)) === 0;

				for (let k = 0; k < OCT_TEXELS; k++) {
					const nx = octNx[k];
					const ny = octNy[k];
					const nz = octNz[k];
					const hemi = (ny * hCos + nz * hSin) * 0.5 + 0.5;
					let lit = gnd + (sky - gnd) * hemi;
					const rvx = 2 * nz * nx;
					const rvy = 2 * nz * ny;
					const rvz = 2 * nz * nz - 1;

					for (let j = 0; j < dirCount; j++) {
						let lx = dirX[j];
						let ly = dirY[j];
						let lz = dirZ[j];
						const dt0 = dirType[j];
						if (dt0 === 1) {
							// strip: pull direction along horizontal tangent toward reflection vector
							const span = dirSpan[j];
							const tx0 = lz;
							const tz0 = -lx;
							const tLen = Math.hypot(tx0, tz0) || 1;
							const u0 = tx0 / tLen;
							const w0 = tz0 / tLen;
							const proj = Math.max(-span, Math.min(span, (rvx - lx) * u0 + (rvz - lz) * w0));
							lx += u0 * proj;
							lz += w0 * proj;
							const inv = 1 / (Math.hypot(lx, ly, lz) || 1);
							lx *= inv;
							ly *= inv;
							lz *= inv;
						} else if (dt0 === 2) {
							// ring: bias light toward circular halo around its axis
							const dot = rvx * lx + rvy * ly + rvz * lz;
							let rx = rvx - dot * lx;
							let ry = rvy - dot * ly;
							let rz = rvz - dot * lz;
							const rl = Math.hypot(rx, ry, rz);
							if (rl > 1e-4) {
								const sRing = dirSpan[j] * 0.65 / rl;
								lx += rx * sRing;
								ly += ry * sRing;
								lz += rz * sRing;
								const inv = 1 / (Math.hypot(lx, ly, lz) || 1);
								lx *= inv;
								ly *= inv;
								lz *= inv;
							}
						}
						const ndotl = nx * lx + ny * ly + nz * lz;
						const diff = evalDiffuse(ndotl, nz, dirWrap[j], diffModel, rough, tSteps, tSoft);
						let spec = 0;
						const spW = dirSpec[j] * specMul;
						if (spW > 0.001 && dirInt[j] > 0) {
							let hx = lx;
							let hy = ly;
							let hz = lz + 1;
							const hl = Math.hypot(hx, hy, hz) || 1;
							hx /= hl;
							hy /= hl;
							hz /= hl;
							let ndoth = nx * hx + ny * hy + nz * hz;
							if (Math.abs(aniso) > 0.02) {
								const stretch = aniso > 0 ? hx * aniso : hy * -aniso;
								ndoth = Math.max(0, ndoth - Math.abs(stretch) * 0.35 + (1 - Math.abs(stretch)) * Math.abs(aniso) * 0.12);
							}
							if (ndoth > 0) spec = Math.pow(ndoth, specPow) * spW * 0.85;
						}
						let sssTerm = 0;
						if (sss > 0.001 && dirInt[j] > 0) {
							sssTerm = Math.max(0, (-ndotl + 0.4) / 1.4) * sss * 0.45;
						}
						lit += (diff + spec + sssTerm) * dirInt[j];
					}

					if (rimAmt > 0.001) {
						const fres = Math.pow(Math.max(0, 1 - Math.abs(nz)), rimPow);
						lit += fres * rimAmt * rimSign;
					}
					if (useRpnOct) lit = evalRpn(rpnCompiled, rpnStack, 0, 0, 0, nx, ny, nz, 1, lightTime, lit, 0, 1);

					octHdr[k] = lit;
					const exposed = lit * effExposure;
					const mapped = evalToneMap(exposed, toneMode, effSolarize);
					octPreview[k] = Math.max(0, Math.min(255, (mapped * 255) | 0));
					if (canFastTone) {
						octTone[k] = mapped;
						octBloom[k] = bBoost > 0 && exposed > bThresh ? Math.min(2.2, (exposed - bThresh) * bBoost) : 0;
					}
				}
				octDirty = false;
			}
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
				let bloomAdd = 0;

				if (L.on) {
					const rnx = normX[i] * cosY - normZ[i] * sinY;
					const rnz1 = normX[i] * sinY + normZ[i] * cosY;
					const rny = normY[i] * cosP - rnz1 * sinP;
					const rnz = normY[i] * sinP + rnz1 * cosP;

					const invSum = 1 / (Math.abs(rnx) + Math.abs(rny) + Math.abs(rnz) + NORMAL_EPS);
					let uOct = rnx * invSum;
					let vOct = rny * invSum;
					if (rnz < 0) {
						const tmpU = uOct;
						uOct = (1 - Math.abs(vOct)) * (tmpU >= 0 ? 1 : -1);
						vOct = (1 - Math.abs(tmpU)) * (vOct >= 0 ? 1 : -1);
					}
					const iu = Math.max(0, Math.min(OCT_SIZE - 1, ((uOct * 0.5 + 0.5) * OCT_SIZE) | 0));
					const iv = Math.max(0, Math.min(OCT_SIZE - 1, ((vOct * 0.5 + 0.5) * OCT_SIZE) | 0));
					const oIdx = iv * OCT_SIZE + iu;

					let mapped;
					if ((lightFlags & (FLAG_SPATIAL | FLAG_GOBO | FLAG_EXPR_SPATIAL)) === 0) {
						mapped = octTone[oIdx];
						if (lightFlags & FLAG_BLOOM) bloomAdd = octBloom[oIdx];
					} else {
						let lit = octHdr[oIdx];
						if (lightFlags & FLAG_SPATIAL) {
							const specMul = L.specular;
							const specPow = L.specPower;
							for (let j = 0; j < spCount; j++) {
								const t = spType[j];
								if (t === 2) {
									const sd = Math.abs(x1 * spDx[j] + y2 * spDy[j] + z2 * spDz[j] - spX[j]);
									const th = spThick[j];
									const u = sd / th;
									if (u < 3.2) lit += Math.exp(-u * u) * spInt[j];
								} else {
									const dx = spX[j] - x1;
									const dy = spY[j] - y2;
									const dz = spZ[j] - z2;
									const dist = Math.hypot(dx, dy, dz);
									const rad = spRad[j];
									if (dist < rad && dist > 1e-4) {
										let att = 1 - dist / rad;
										att *= att;
										const invDist = 1 / dist;
										const lx = dx * invDist;
										const ly = dy * invDist;
										const lz = dz * invDist;
										if (t === 1) {
											const cd = -(lx * spDx[j] + ly * spDy[j] + lz * spDz[j]);
											const co = spConeOut[j];
											if (cd <= co) continue;
											const ci = spConeIn[j];
											if (cd < ci) {
												const f = (cd - co) / Math.max(1e-4, ci - co);
												att *= f * f * (3 - 2 * f);
											}
										}
										const ndotl = rnx * lx + rny * ly + rnz * lz;
										const w = spWrap[j];
										const diff = Math.max(0, (ndotl + w) / (1 + w));
										let spec = 0;
										if (spSpec[j] * specMul > 0.001 && spInt[j] > 0) {
											const hx = lx;
											const hy = ly;
											const hz = lz + 1;
											const ndoth = (rnx * hx + rny * hy + rnz * hz) / (Math.hypot(hx, hy, hz) || 1);
											if (ndoth > 0) spec = Math.pow(ndoth, specPow) * spSpec[j] * specMul * 0.85;
										}
										lit += (diff + spec) * spInt[j] * att;
									}
								}
							}
						}
						if (lightFlags & FLAG_GOBO) {
							const gm = evalGobo(x1, y2, z2, L.gobo, goboCos, goboSin, goboPhaseNow);
							lit *= 1 - L.gobo.strength + L.gobo.strength * gm;
						}
						if (lightFlags & FLAG_EXPR_SPATIAL) {
							lit = evalRpn(rpnCompiled, rpnStack, x1, y2, z2, rnx, rny, rnz, depth, lightTime, lit, i, n);
						}
						const exposed = lit * effExposure;
						mapped = evalToneMap(exposed, L.toneMap, effSolarize);
						if ((lightFlags & FLAG_BLOOM) && exposed > L.bloomThresh) {
							bloomAdd = Math.min(2.2, (exposed - L.bloomThresh) * L.bloomBoost);
						}
					}

					const litWeight = ink ? Math.max(0.14, 1.12 - mapped * 0.88) : mapped;
					shade = Math.max(0, Math.min(1, dFade * litWeight + bloomAdd * 0.18));
					if (lightFlags & FLAG_FOG) {
						const fogK = Math.max(0, Math.min(1, (depth - NEAR_DEPTH * CAM_DIST) * DEPTH_RANGE * L.fog * 1.65));
						const fogTarget = L.fogInvert ? 1 : 0;
						shade += (fogTarget - shade) * fogK;
					}
				}

				let ptSize = (r.size + bloomAdd) * scaleMul;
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
			const prevNormMode = s.light.normalMode;
			const prevNormJitter = s.light.normalJitter;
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
			if (patch.light) {
				sanitizeLight(s.light, patch.light);
				octDirty = true;
			}
			if (s.render.quality !== prevQuality) resize();
			if (lutDirty || JSON.stringify(s.color.stops) !== prevStops) buildLut();
			if (heavy) buildTargets(!playing);
			else {
				if (s.light.normalMode !== prevNormMode || s.light.normalJitter !== prevNormJitter) computeNormals();
				if (s.color.mode !== prevColorMode) rebuildColors();
			}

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
			resetLightTime() {
				lightTime = 0;
				octDirty = true;
				if (!playing) renderScene(0, ctx, rw, rh, false);
			},
			lightState: () => ({
				oct: octPreview,
				octSize: OCT_SIZE,
				handles: lightHandles,
				err: rpnCompiled.err,
				ops: rpnCompiled.len,
				spatial: rpnCompiled.spatial,
				maxOps: RPN_MAX_OPS,
			}),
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
		const MAX_SRC_BYTES = 524288;
		customElements.define(
			tag,
			class extends HTMLElement {
				connectedCallback() {
					const src = this.getAttribute('src');
					if (src) {
						const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
						this._ac = ac;
						fetch(src, ac ? { signal: ac.signal } : undefined)
							.then((res) => (res.ok ? res.text() : '{}'))
							.then((txt) => {
								if (!this.isConnected || txt.length > MAX_SRC_BYTES) return;
								let preset = {};
								try {
									preset = JSON.parse(txt);
								} catch (e) {}
								this._fx = mount(this, preset);
							})
							.catch(() => {});
						return;
					}
					let preset = {};
					const scriptEl = this.querySelector('script[type="application/json"]');
					const raw = scriptEl ? scriptEl.textContent : this.getAttribute('preset');
					try {
						preset = JSON.parse(raw || '{}');
					} catch (e) {}
					this._fx = mount(this, preset);
				}
				disconnectedCallback() {
					if (this._ac) this._ac.abort();
					if (this._fx) this._fx.destroy();
				}
			}
		);
	}

	return { mount, defineElement, defaults: DEFAULTS, shapes: SHAPES, clone, merge };
}
