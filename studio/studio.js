(function () {
	const FX = createParticleFX(createShapes());

	const COLOR_MODES = ['index', 'radius', 'height', 'angle', 'random'];
	const QUALITIES = ['potato', 'normal', 'ultra'];
	const LIGHT_MODES = ['off', 'studio', 'dynamic', 'cursor'];
	const ASPECTS = ['fill', '1:1', '16:9', '9:16', '4:3', '3:4', '21:9'];
	const SEED_MAX = 1e9;
	const NOTE_MS = 1500;
	const STATS_MS = 500;
	const FRAME_PADDING = 36;
	const POS_LIMIT = 1.2;
	const ZOOM_MIN = 0.2;
	const ZOOM_MAX = 4;
	const TILT_LIMIT = 1.5;
	const ORBIT_SENS = 0.008;
	const WHEEL_SENS = 0.0012;
	const TWIST_RANGE = 2;
	const NOISE_MAX = 0.08;
	const MOD_CHANCE = 0.4;
	const RANDOM_TONE_CHANCE = 0.45;
	const LUMA_R = 0.299;
	const LUMA_G = 0.587;
	const LUMA_B = 0.114;
	const TONE_STEPS = [0, 0.34, 0.68, 1];
	const FORMULA_HINT =
		'Variables: t (0-1 along the particles), u, v (random 0-1), a, b, c (params), i, n. Functions: sin cos tan abs sqrt pow exp log atan2 min max floor. Constants: PI TAU';
	const COMMENT_LINES = /^[ \t]*\/\/.*$/gm;
	const DECLARATION = /^\t(?:const|function) ([\w$]+)/;

	// strictly monochrome palettes: pure black, white, and neutral grays only
	const PALETTES = {
		Silver: { bg: '#000000', stops: ['#383838', '#787878', '#bdbdbd', '#ffffff'] },
		White: { bg: '#000000', stops: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'] },
		Noir: { bg: '#000000', stops: ['#1c1c1c', '#4d4d4d', '#9e9e9e', '#f2f2f2'] },
		Mist: { bg: '#121212', stops: ['#303030', '#6e6e6e', '#b4b4b4', '#ececec'] },
		Ink: { bg: '#ffffff', stops: ['#000000', '#000000', '#000000', '#000000'] },
		Paper: { bg: '#ffffff', stops: ['#000000', '#262626', '#545454', '#8e8e8e'] },
		Graphite: { bg: '#f4f4f4', stops: ['#0d0d0d', '#3a3a3a', '#707070', '#a6a6a6'] },
		Chalk: { bg: '#e6e6e6', stops: ['#141414', '#484848', '#8a8a8a', '#cccccc'] },
	};

	// partial presets merged over runtime defaults; color.palette expands to monochrome stops and bg
	const GALLERY = {
		'Black hole': {
			shape: 'blackhole',
			params: { a: 0.3, b: 0.4, c: 0.5 },
			count: 14000,
			motion: { swirl: 1.6, spin: 0.15, tilt: 0.45 },
			color: { mode: 'radius', palette: 'Silver' },
			light: { mode: 'studio', angle: 0.65, height: 0.55, strength: 1.15, ambient: 0.2, rim: 0.7, specular: 0.6 },
			render: { trail: 0.45 },
		},
		'Half eclipse': {
			shape: 'blackhole',
			params: { a: 0.25, b: 0.45, c: 0.35 },
			count: 14000,
			mods: { cut: 0.5, cutAngle: 0 },
			motion: { swirl: 1.2, spin: 0.1, tilt: 0.5 },
			color: { mode: 'radius', palette: 'Noir' },
			light: { mode: 'studio', angle: 0.75, height: 0.5, strength: 1.2, ambient: 0.18, rim: 0.8, specular: 0.65 },
			render: { trail: 0.4, zoom: 1.35, x: -0.35, y: 0 },
		},
		Galaxy: {
			shape: 'galaxy',
			params: { a: 0.4, b: 0.6, c: 0.3 },
			count: 14000,
			motion: { swirl: 0.8, spin: 0.1, tilt: 0.85 },
			color: { mode: 'radius', palette: 'Silver' },
			light: { mode: 'studio', angle: 0.55, height: 0.6, strength: 1.1, ambient: 0.22, rim: 0.55, specular: 0.5 },
		},
		Leaf: {
			shape: 'leaf',
			params: { a: 0.5, b: 0.6, c: 0.8 },
			count: 10000,
			motion: { spin: 0.45, tilt: 0.1 },
			color: { mode: 'height', palette: 'Silver' },
			light: { mode: 'studio', angle: 0.7, height: 0.55, strength: 1.15, ambient: 0.2, rim: 0.65, specular: 0.55 },
		},
		'Ink leaf': {
			shape: 'leaf',
			params: { a: 0.5, b: 0.6, c: 0.8 },
			count: 10000,
			motion: { spin: 0.45, tilt: 0.1 },
			color: { mode: 'height', palette: 'Ink' },
			light: { mode: 'studio', angle: 0.7, height: 0.55, strength: 1.1, ambient: 0.15, rim: 0.6, specular: 0.5 },
			render: { trail: 0, size: 1 },
		},
		Fern: {
			shape: 'fern',
			params: { a: 0.4, b: 0.5, c: 0.5 },
			count: 12000,
			motion: { spin: 0.3, tilt: 0.05 },
			color: { mode: 'height', palette: 'Paper' },
			light: { mode: 'studio', angle: 0.6, height: 0.5, strength: 1, ambient: 0.2, rim: 0.45, specular: 0.35 },
			render: { trail: 0.15 },
		},
		Sunflower: {
			shape: 'phyllotaxis',
			params: { a: 0.62, b: 0.5, c: 0.15 },
			count: 10000,
			motion: { spin: 0.2, tilt: 0.9, pulse: 0.04 },
			color: { mode: 'radius', palette: 'Noir' },
			light: { mode: 'studio', angle: 0.6, height: 0.6, strength: 1.15, ambient: 0.2, rim: 0.6, specular: 0.55 },
		},
		Attractor: {
			shape: 'lorenz',
			params: { a: 0.1, b: 0.3, c: 0.5 },
			count: 16000,
			motion: { spin: 0.35, tilt: 0.1 },
			color: { mode: 'index', palette: 'White' },
			light: { mode: 'studio', angle: 0.5, height: 0.4, strength: 1, ambient: 0.28, rim: 0.6, specular: 0.4 },
			render: { trail: 0.6 },
		},
		Cube: {
			shape: 'cube',
			params: { a: 0.6, b: 0, c: 0.5 },
			count: 9000,
			motion: { spin: 0.55, tilt: 0.5 },
			color: { mode: 'index', palette: 'Silver' },
			light: { mode: 'studio', angle: 0.6, height: 0.55, strength: 1.2, ambient: 0.2, rim: 0.7, specular: 0.65 },
		},
		Knot: {
			shape: 'torusknot',
			params: { a: 0.33, b: 0.17, c: 0.3 },
			count: 10000,
			motion: { spin: 0.45, tilt: 0.3 },
			color: { mode: 'index', palette: 'Graphite' },
			light: { mode: 'studio', angle: 0.65, height: 0.5, strength: 1.15, ambient: 0.2, rim: 0.65, specular: 0.55 },
			render: { trail: 0.2 },
		},
		Mandala: {
			shape: 'mandala',
			params: { a: 0.6, b: 0.5, c: 0.4 },
			count: 12000,
			motion: { spin: 0.15, tilt: 0.1, pulse: 0.03 },
			color: { mode: 'radius', palette: 'Noir' },
			light: { mode: 'studio', angle: 0.5, height: 0.6, strength: 1.15, ambient: 0.2, rim: 0.6, specular: 0.5 },
		},
		Torus: {
			shape: 'formula',
			formula: {
				x: '(0.8+0.3*cos(v*TAU))*cos(u*TAU)',
				y: '0.3*sin(v*TAU)+a*0.15*sin(u*TAU*6)',
				z: '(0.8+0.3*cos(v*TAU))*sin(u*TAU)',
			},
			params: { a: 0.5, b: 0.5, c: 0.5 },
			count: 12000,
			motion: { spin: 0.3, tilt: 0.6 },
			color: { mode: 'angle', palette: 'Silver' },
			light: { mode: 'cursor', strength: 1.25, ambient: 0.2, rim: 0.6, specular: 0.65 },
		},
	};

	// studio-only preview and manipulation settings: intentionally never exported
	const studio = {
		aspect: 'fill',
		tool: 'move',
		wheelZoom: true,
		guides: false,
	};

	const stage = document.getElementById('stage');
	const panel = document.getElementById('panel');
	const stats = document.getElementById('stats');
	const frame = el('div', { className: 'frame' }, [el('div', { className: 'guides' })]);
	stage.append(frame);
	const toast = el('div', { className: 'toast' });
	document.body.append(toast);

	let paused = false;
	let noteTimer = 0;
	let grab = null;
	const syncers = [];
	const studioSyncers = [];

	function el(tag, props, children) {
		const node = Object.assign(document.createElement(tag), props);
		if (children) node.append(...children);
		return node;
	}

	function btn(label, onClick) {
		return el('button', {
			textContent: label,
			onclick(e) {
				e.currentTarget.blur();
				onClick();
			},
		});
	}

	// 'render.bg' + '#fff' -> { render: { bg: '#fff' } }
	function nest(path, value) {
		return path.split('.').reduceRight((acc, key) => ({ [key]: acc }), value);
	}

	function get(obj, path) {
		return path.split('.').reduce((o, key) => o[key], obj);
	}

	function clamp(value, min, max) {
		return Math.max(min, Math.min(max, value));
	}

	function round2(value) {
		return Math.round(value * 100) / 100;
	}

	const rand = (min, max) => min + Math.random() * (max - min);
	const pick = (list) => list[Math.floor(Math.random() * list.length)];

	function hexToGray(hex) {
		const v = parseInt(String(hex).slice(1), 16);
		if (!isFinite(v)) return 0;
		return clamp(Math.round(LUMA_R * ((v >> 16) & 255) + LUMA_G * ((v >> 8) & 255) + LUMA_B * (v & 255)), 0, 255);
	}

	function grayToHex(gray) {
		const c = clamp(Math.round(gray), 0, 255)
			.toString(16)
			.padStart(2, '0');
		return '#' + c + c + c;
	}

	function hexToPercent(hex) {
		return Math.round((hexToGray(hex) / 255) * 100);
	}

	function percentToHex(pct) {
		return grayToHex((pct / 100) * 255);
	}

	function note(text) {
		toast.textContent = text;
		toast.classList.add('show');
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => toast.classList.remove('show'), NOTE_MS);
	}

	function sizeOf(text) {
		return (new Blob([text]).size / 1024).toFixed(1) + ' KB';
	}

	async function copyText(text, message) {
		try {
			await navigator.clipboard.writeText(text);
		} catch (e) {
			const area = el('textarea', { value: text });
			document.body.append(area);
			area.select();
			document.execCommand('copy');
			area.remove();
		}
		note((message || 'Copied') + ' · ' + sizeOf(text));
	}

	function download(name, text) {
		const link = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/html' })), download: name });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), NOTE_MS);
		note('Downloaded · ' + sizeOf(text));
	}

	function sanitizePreset(raw) {
		const out = FX.clone(raw || {});
		delete out.move;
		if (out.render) {
			delete out.render.aspect;
			if ('bg' in out.render) out.render.bg = grayToHex(hexToGray(out.render.bg));
		}
		if (out.color && Array.isArray(out.color.stops)) {
			out.color.stops = out.color.stops.map((hex) => grayToHex(hexToGray(hex)));
		}
		return out;
	}

	function fromGallery(item) {
		const out = FX.clone(item);
		const palette = PALETTES[out.color.palette] || PALETTES.Silver;
		delete out.color.palette;
		out.color.stops = palette.stops.slice();
		out.render = Object.assign({ bg: palette.bg }, out.render);
		return out;
	}

	function initialPreset() {
		try {
			return sanitizePreset(JSON.parse(decodeURIComponent(location.hash.slice(1))));
		} catch (e) {
			return fromGallery(GALLERY['Black hole']);
		}
	}

	// ---------- studio-only preview frame & direct canvas manipulation ----------
	function aspectOf(name) {
		const parts = String(name).split(':');
		const ratio = parts[0] / parts[1];
		return ratio > 0 && isFinite(ratio) ? ratio : 0;
	}

	function layoutFrame() {
		const ratio = aspectOf(studio.aspect);
		frame.classList.toggle('boxed', ratio > 0);
		frame.classList.toggle('show-guides', studio.guides);
		if (!ratio) {
			frame.style.width = '100%';
			frame.style.height = '100%';
			return;
		}
		const maxW = Math.max(64, stage.clientWidth - FRAME_PADDING * 2);
		const maxH = Math.max(64, stage.clientHeight - FRAME_PADDING * 2);
		let w = maxW;
		let h = maxH;
		if (w / h > ratio) w = h * ratio;
		else h = w / ratio;
		frame.style.width = Math.round(w) + 'px';
		frame.style.height = Math.round(h) + 'px';
	}

	layoutFrame();
	const fx = FX.mount(frame, initialPreset(), { forceMotion: true });

	function applyPreset(patch) {
		fx.set(FX.merge(FX.clone(FX.defaults), sanitizePreset(patch)));
		syncUI();
	}

	function applyPalette(palette) {
		fx.set({ color: { stops: palette.stops }, render: { bg: palette.bg } });
		syncUI();
	}

	function randomMonochrome() {
		const lightBg = Math.random() < 0.35;
		const bg = lightBg ? Math.round(rand(235, 255)) : Math.round(rand(0, 22));
		const lo = lightBg ? Math.round(rand(0, 35)) : Math.round(rand(35, 85));
		const hi = lightBg ? Math.round(rand(115, 175)) : Math.round(rand(220, 255));
		const stops = TONE_STEPS.map((t) => grayToHex(lo + (hi - lo) * t));
		return { bg: grayToHex(bg), stops };
	}

	function invertTones() {
		const p = fx.getPreset();
		fx.set({
			color: { stops: p.color.stops.map((hex) => grayToHex(255 - hexToGray(hex))) },
			render: { bg: grayToHex(255 - hexToGray(p.render.bg)) },
		});
		syncUI();
	}

	function setFraming(patch) {
		fx.set(patch);
		syncUI();
	}

	function resetFraming() {
		setFraming({
			render: { x: 0, y: 0, zoom: 1 },
			motion: { yaw: 0, tilt: FX.defaults.motion.tilt },
			mods: { cut: 0, cutAngle: 0 },
		});
	}

	frame.addEventListener('pointerdown', (e) => {
		if (e.button !== 0 && e.button !== 2) return;
		const swap = e.button === 2 || e.shiftKey;
		const mode = swap ? (studio.tool === 'move' ? 'orbit' : 'move') : studio.tool;
		grab = { x: e.clientX, y: e.clientY, mode };
		frame.classList.add('dragging');
		frame.setPointerCapture(e.pointerId);
	});

	frame.addEventListener('pointermove', (e) => {
		if (!grab) return;
		const dx = e.clientX - grab.x;
		const dy = e.clientY - grab.y;
		grab.x = e.clientX;
		grab.y = e.clientY;
		const p = fx.getPreset();
		if (grab.mode === 'move') {
			const w = Math.max(1, frame.clientWidth);
			const h = Math.max(1, frame.clientHeight);
			setFraming({
				render: {
					x: round2(clamp(p.render.x + dx / w, -POS_LIMIT, POS_LIMIT)),
					y: round2(clamp(p.render.y + dy / h, -POS_LIMIT, POS_LIMIT)),
				},
			});
		} else {
			let yaw = p.motion.yaw + dx * ORBIT_SENS;
			if (yaw > Math.PI) yaw -= Math.PI * 2;
			else if (yaw < -Math.PI) yaw += Math.PI * 2;
			setFraming({
				motion: {
					yaw: round2(yaw),
					tilt: round2(clamp(p.motion.tilt + dy * ORBIT_SENS, -TILT_LIMIT, TILT_LIMIT)),
				},
			});
		}
	});

	function endGrab() {
		if (!grab) return;
		grab = null;
		frame.classList.remove('dragging');
	}

	frame.addEventListener('pointerup', endGrab);
	frame.addEventListener('pointercancel', endGrab);
	frame.addEventListener('contextmenu', (e) => e.preventDefault());
	frame.addEventListener('dblclick', resetFraming);
	frame.addEventListener(
		'wheel',
		(e) => {
			if (!studio.wheelZoom) return;
			e.preventDefault();
			const next = clamp(fx.getPreset().render.zoom * Math.exp(-e.deltaY * WHEEL_SENS), ZOOM_MIN, ZOOM_MAX);
			setFraming({ render: { zoom: round2(next) } });
		},
		{ passive: false }
	);

	new ResizeObserver(layoutFrame).observe(stage);

	// ---------- export: only what the scene uses (never studio preview or movement controls) ----------
	function diff(value, base) {
		if (value && typeof value === 'object' && !Array.isArray(value)) {
			const out = {};
			Object.keys(value).forEach((key) => {
				const part = diff(value[key], base ? base[key] : undefined);
				if (part !== undefined) out[key] = part;
			});
			return Object.keys(out).length ? out : undefined;
		}
		return JSON.stringify(value) === JSON.stringify(base) ? undefined : value;
	}

	function exportPreset() {
		const preset = fx.getPreset();
		if (preset.shape !== 'formula') delete preset.formula;
		if (preset.light.mode === 'off') delete preset.light;
		if (!preset.mods.cut) delete preset.mods.cutAngle;
		return diff(preset, FX.defaults) || {};
	}

	function compact(code) {
		return code
			.replace(COMMENT_LINES, '')
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean)
			.join('\n');
	}

	// the shape library reduced to the one generator in use plus the helpers it needs
	function shapesCode(name) {
		const src = String(createShapes).replace(COMMENT_LINES, '');
		const cut = src.indexOf('\n\treturn {\n');
		const block = cut < 0 ? null : new RegExp('\\n\\t\\t' + name + ': \\{[\\s\\S]*?\\n\\t\\t\\},').exec(src.slice(cut));
		if (!block) return 'const SHAPES = (' + src + ')();';
		const units = src.slice(src.indexOf('\n') + 1, cut).split(/\n(?=\t(?:const|function) )/);
		const kept = new Set();
		let text = block[0];
		let grew = true;
		while (grew) {
			grew = false;
			units.forEach((unit) => {
				if (kept.has(unit)) return;
				if (new RegExp('\\b' + DECLARATION.exec(unit)[1] + '\\b').test(text)) {
					kept.add(unit);
					text += unit;
					grew = true;
				}
			});
		}
		const shape = block[0].replace(/\n\t\t\tgroup: '[^']*',/, '');
		return 'const SHAPES = (function () {\n' + units.filter((unit) => kept.has(unit)).join('\n') + '\nreturn {' + shape + '\n};\n})();';
	}

	// the runtime without the web component (unless wanted), the formula default (unless used) and studio-only return keys
	function runtimeCode(component, shape) {
		let src = String(createParticleFX).replace(COMMENT_LINES, '');
		if (!component) src = src.replace(/\n\tfunction defineElement\(tag\) \{[\s\S]*?\n\t\}\n/, '\n');
		if (shape !== 'formula') src = src.replace(/\n\t\tformula: [^\n]*/, '');
		return src.replace(/\n\treturn \{ mount[^\n]*\};/, '\n\treturn { mount' + (component ? ', defineElement' : '') + ' };');
	}

	function bundle(component) {
		const shape = fx.getPreset().shape;
		return compact(shapesCode(shape) + '\nconst ParticleFX = (' + runtimeCode(component, shape) + ')(SHAPES);');
	}

	function snippet(component) {
		const json = JSON.stringify(exportPreset()).replace(/</g, '\\u003c');
		const code = bundle(component);
		if (!component) return '<script>\n' + code + '\nconst fx = ParticleFX.mount(null, ' + json + ');\n</script>';
		const attr = json.replace(/&/g, '&amp;').replace(/'/g, '&#39;');
		return (
			'<script>\n' + code + '\nParticleFX.defineElement();\n</script>\n' +
			"<particle-fx preset='" + attr + "' style=\"display:block;width:100%;height:100vh\"></particle-fx>"
		);
	}

	function pageHtml() {
		const bg = grayToHex(hexToGray(fx.getPreset().render.bg));
		return (
			'<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
			'<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Particle FX</title>\n' +
			'<style>html, body { margin: 0; height: 100%; }\nhtml { background: ' + bg + '; }</style>\n</head>\n<body>\n' +
			snippet(false) + '\n</body>\n</html>\n'
		);
	}

	function importJson() {
		const text = prompt('Paste preset JSON');
		if (!text) return;
		try {
			applyPreset(JSON.parse(text));
		} catch (e) {
			note('Invalid JSON');
		}
	}

	// ---------- actions ----------
	function randomize() {
		fx.set({
			seed: Math.floor(Math.random() * SEED_MAX),
			params: { a: Math.random(), b: Math.random(), c: Math.random() },
			mods: {
				twist: Math.random() < MOD_CHANCE ? round2(rand(-TWIST_RANGE, TWIST_RANGE)) : 0,
				noise: Math.random() < MOD_CHANCE ? round2(rand(0, NOISE_MAX)) : 0,
			},
			color: { mode: pick(COLOR_MODES) },
		});
		applyPalette(Math.random() < RANDOM_TONE_CHANCE ? randomMonochrome() : pick(Object.values(PALETTES)));
	}

	function togglePause() {
		paused = !paused;
		if (paused) fx.pause();
		else fx.play();
		syncStudioUI();
	}

	function toggleFullscreen() {
		if (document.fullscreenElement) document.exitFullscreen();
		else document.documentElement.requestFullscreen();
	}

	function toggleUi() {
		document.body.classList.toggle('hide-ui');
		layoutFrame();
	}

	function toggleTool() {
		studio.tool = studio.tool === 'move' ? 'orbit' : 'move';
		syncStudioUI();
	}

	function toggleGuides() {
		studio.guides = !studio.guides;
		layoutFrame();
		syncStudioUI();
	}

	// ---------- controls ----------
	const shapeGroups = {};
	Object.keys(FX.shapes).forEach((name) => {
		const group = FX.shapes[name].group;
		(shapeGroups[group] = shapeGroups[group] || []).push(name);
	});

	const range = (path, label, min, max, step) => ({ path, label, input: { type: 'range', min, max, step } });
	const select = (path, label, options) => ({ path, label, options });
	const check = (path, label) => ({ path, label, input: { type: 'checkbox' } });
	const tone = (path, label) => ({ path, label, tone: true });
	const number = (path, label) => ({ path, label, input: { type: 'number', step: 1 } });
	const text = (path, label) => ({ path, label, input: { type: 'text', spellcheck: false, title: FORMULA_HINT } });

	const SECTIONS = {
		Framing: [
			range('render.x', 'Pos X', -POS_LIMIT, POS_LIMIT, 0.01),
			range('render.y', 'Pos Y', -POS_LIMIT, POS_LIMIT, 0.01),
			range('render.zoom', 'Scale', ZOOM_MIN, ZOOM_MAX, 0.05),
			range('motion.yaw', 'Yaw', -3.14, 3.14, 0.02),
			range('mods.cut', 'Half-cut', 0, 0.95, 0.01),
			range('mods.cutAngle', 'Cut angle', -3.14, 3.14, 0.02),
		],
		Shape: [
			select('shape', 'Shape', shapeGroups),
			range('params.a', 'Param A', 0, 1, 0.01),
			range('params.b', 'Param B', 0, 1, 0.01),
			range('params.c', 'Param C', 0, 1, 0.01),
			number('seed', 'Seed'),
			range('count', 'Particles', 500, 30000, 500),
		],
		Formula: [text('formula.x', 'x ='), text('formula.y', 'y ='), text('formula.z', 'z =')],
		Modifiers: [
			range('mods.twist', 'Twist', -3, 3, 0.05),
			range('mods.noise', 'Noise', 0, 0.2, 0.005),
			check('mods.mirror', 'Mirror'),
		],
		Motion: [
			range('motion.speed', 'Speed', 0, 3, 0.05),
			range('motion.spin', 'Spin', -2, 2, 0.05),
			range('motion.tilt', 'Tilt', -TILT_LIMIT, TILT_LIMIT, 0.05),
			range('motion.swirl', 'Swirl', 0, 4, 0.05),
			range('motion.wave', 'Wave', 0, 0.5, 0.01),
			range('motion.pulse', 'Pulse', 0, 0.3, 0.01),
			range('motion.morph', 'Morph speed', 1, 20, 0.5),
		],
		Tone: [
			select('color.mode', 'Tone by', COLOR_MODES),
			tone('color.stops.0', 'Tone 1'),
			tone('color.stops.1', 'Tone 2'),
			tone('color.stops.2', 'Tone 3'),
			tone('color.stops.3', 'Tone 4'),
			tone('render.bg', 'Background'),
			check('render.transparent', 'Transparent'),
		],
		Light: [
			select('light.mode', 'Mode', LIGHT_MODES),
			range('light.angle', 'Direction', -3.14, 3.14, 0.02),
			range('light.height', 'Elevation', -1, 1, 0.02),
			range('light.speed', 'Orbit speed', -3, 3, 0.05),
			range('light.strength', 'Strength', 0, 2, 0.05),
			range('light.ambient', 'Ambient', 0, 1, 0.05),
			range('light.rim', 'Rim light', 0, 1.5, 0.05),
			range('light.specular', 'Specular', 0, 1.5, 0.05),
		],
		Render: [
			select('render.quality', 'Quality', QUALITIES),
			check('render.auto', 'Auto-adapt'),
			check('render.smooth', 'Smooth dots'),
			range('render.trail', 'Trails', 0, 0.95, 0.01),
			range('render.size', 'Point size', 1, 3, 1),
		],
	};

	function addControl(spec) {
		if (spec.tone) {
			const swatch = el('span', { className: 'swatch' });
			const input = el('input', { type: 'range', min: 0, max: 100, step: 1 });
			const out = el('output');
			input.addEventListener('input', () => {
				const pct = Number(input.value);
				const hex = percentToHex(pct);
				swatch.style.background = hex;
				out.textContent = pct + '%';
				fx.set(nest(spec.path, hex));
			});
			syncers.push((preset) => {
				const pct = hexToPercent(get(preset, spec.path));
				input.value = pct;
				swatch.style.background = percentToHex(pct);
				out.textContent = pct + '%';
			});
			return el('label', { className: 'row tone-row' }, [el('span', { textContent: spec.label }), swatch, input, out]);
		}
		const type = spec.input && spec.input.type;
		const isCheck = type === 'checkbox';
		const isRange = type === 'range';
		const isNumeric = isRange || type === 'number';
		let input;
		if (spec.options) {
			input = el('select');
			const groups = Array.isArray(spec.options) ? { '': spec.options } : spec.options;
			Object.keys(groups).forEach((group) => {
				const parent = group ? input.appendChild(el('optgroup', { label: group })) : input;
				groups[group].forEach((name) => parent.append(el('option', { value: name, textContent: name })));
			});
		} else {
			input = el('input', spec.input);
		}
		const out = el('output');
		input.addEventListener('input', () => {
			const value = isCheck ? input.checked : isNumeric ? Number(input.value) : input.value;
			if (isRange) out.textContent = value;
			fx.set(nest(spec.path, value));
		});
		syncers.push((preset) => {
			const value = get(preset, spec.path);
			if (isCheck) input.checked = value;
			else input.value = value;
			if (isRange) out.textContent = value;
		});
		return el('label', { className: 'row' }, [el('span', { textContent: spec.label }), input, out]);
	}

	function syncUI() {
		const preset = fx.getPreset();
		syncers.forEach((sync) => sync(preset));
	}

	function syncStudioUI() {
		studioSyncers.forEach((sync) => sync());
	}

	function section(title, children, open) {
		return el('details', { open: open !== false }, [el('summary', { textContent: title }), ...children]);
	}

	function buildCanvasSection() {
		const aspectSelect = el('select');
		ASPECTS.forEach((name) => aspectSelect.append(el('option', { value: name, textContent: name })));
		aspectSelect.value = studio.aspect;
		aspectSelect.addEventListener('input', () => {
			studio.aspect = aspectSelect.value;
			layoutFrame();
		});

		const moveBtn = btn('Move (M)', () => {
			studio.tool = 'move';
			syncStudioUI();
		});
		const orbitBtn = btn('Orbit (M)', () => {
			studio.tool = 'orbit';
			syncStudioUI();
		});
		const guidesBtn = btn('Guides (G)', toggleGuides);
		const wheelCheck = el('input', { type: 'checkbox', checked: studio.wheelZoom });
		wheelCheck.addEventListener('input', () => {
			studio.wheelZoom = wheelCheck.checked;
		});

		studioSyncers.push(() => {
			moveBtn.classList.toggle('active', studio.tool === 'move');
			orbitBtn.classList.toggle('active', studio.tool === 'orbit');
			guidesBtn.classList.toggle('active', studio.guides);
		});

		return section('Canvas · Studio only', [
			el('p', { className: 'hint', textContent: 'Preview frame & drag tool are never exported. Shift or R-drag swaps Move/Orbit.' }),
			el('label', { className: 'row' }, [el('span', { textContent: 'Aspect' }), aspectSelect, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Wheel zoom' }), wheelCheck, el('output')]),
			el('div', { className: 'btns btns-3' }, [moveBtn, orbitBtn, guidesBtn]),
		]);
	}

	function buildFramingExtras() {
		return el('div', { className: 'btns btns-3' }, [
			btn('Left 1⁄2', () => setFraming({ render: { x: -0.5, y: 0 } })),
			btn('Center', () => setFraming({ render: { x: 0, y: 0 } })),
			btn('Right 1⁄2', () => setFraming({ render: { x: 0.5, y: 0 } })),
			btn('Top 1⁄2', () => setFraming({ render: { x: 0, y: -0.5 } })),
			btn('Bottom 1⁄2', () => setFraming({ render: { x: 0, y: 0.5 } })),
			btn('Half slice', () => setFraming({ mods: { cut: fx.getPreset().mods.cut ? 0 : 0.5 } })),
			btn('Reset frame', resetFraming),
		]);
	}

	function buildPanel() {
		panel.append(el('h1', { textContent: 'Particle Studio' }));
		const pauseBtn = btn('Pause (Space)', togglePause);
		studioSyncers.push(() => pauseBtn.classList.toggle('active', paused));

		panel.append(
			section('Studio', [
				el('div', { className: 'btns' }, [
					btn('Randomize (R)', randomize),
					pauseBtn,
					btn('Fullscreen (F)', toggleFullscreen),
					btn('Hide UI (H)', toggleUi),
				]),
			])
		);
		panel.append(buildCanvasSection());
		panel.append(
			section('Gallery', [
				el('div', { className: 'btns' }, Object.keys(GALLERY).map((name) => btn(name, () => applyPreset(fromGallery(GALLERY[name]))))),
			])
		);
		panel.append(
			section('Monochrome', [
				el('div', { className: 'btns' }, [
					...Object.keys(PALETTES).map((name) => btn(name, () => applyPalette(PALETTES[name]))),
					btn('Random tones', () => applyPalette(randomMonochrome())),
					btn('Invert B/W', invertTones),
				]),
			])
		);
		Object.keys(SECTIONS).forEach((name) => {
			const children = SECTIONS[name].map(addControl);
			if (name === 'Framing') children.push(buildFramingExtras());
			panel.append(section(name, children, name !== 'Formula'));
		});
		panel.append(
			section('Export', [
				el('div', { className: 'btns' }, [
					btn('Copy preset JSON', () => copyText(JSON.stringify(exportPreset()))),
					btn('Copy share link', () => copyText(location.href.split('#')[0] + '#' + encodeURIComponent(JSON.stringify(exportPreset())))),
					btn('Copy background snippet', () => copyText(snippet(false), 'Copied: paste before </body>')),
					btn('Copy <particle-fx>', () => copyText(snippet(true), 'Copied: paste in your page')),
					btn('Download HTML', () => download('particle-fx.html', pageHtml())),
					btn('Import JSON', importJson),
				]),
			])
		);
		syncUI();
		syncStudioUI();
	}

	const HOTKEYS = { r: randomize, ' ': togglePause, f: toggleFullscreen, h: toggleUi, m: toggleTool, g: toggleGuides };
	document.addEventListener('keydown', (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.target.matches('select, textarea, input[type=number], input[type=text]')) return;
		const action = HOTKEYS[e.key.toLowerCase()];
		if (!action) return;
		e.preventDefault();
		action();
	});

	setInterval(() => {
		const s = fx.stats();
		const aspectTag = studio.aspect === 'fill' ? '' : ' · ' + studio.aspect;
		stats.textContent = Math.round(s.fps) + ' fps · ' + s.n + ' pts' + aspectTag + ' · ' + s.w + '×' + s.h;
	}, STATS_MS);

	buildPanel();
})();