(function () {
	const FX = createParticleFX(createShapes());

	const COLOR_MODES = ['index', 'radius', 'height', 'angle', 'random'];
	const QUALITIES = ['potato', 'normal', 'ultra'];
	const LIGHT_MODES = ['off', 'studio', 'dynamic', 'cursor'];
	const ASPECTS = ['fill', '16:9', '9:16', '4:3', '3:4', '1:1', '21:9'];
	const SEED_MAX = 1e9;
	const NOTE_MS = 1500;
	const STATS_MS = 500;
	const TWIST_RANGE = 2;
	const NOISE_MAX = 0.08;
	const MOD_CHANCE = 0.4;
	const RANDOM_COLOR_CHANCE = 0.5;
	const DARK_BG = '#05060b';
	const LIGHTNESS_RAMP = [0.28, 0.5, 0.68, 0.88];
	const HUE_SPREAD_MIN = 20;
	const HUE_SPREAD_MAX = 120;
	const SAT_MIN = 0.6;
	const FORMULA_HINT =
		'Variables: t (0-1 along the particles), u, v (random 0-1), a, b, c (params), i, n. Functions: sin cos tan abs sqrt pow exp log atan2 min max floor. Constants: PI TAU';
	const COMMENT_LINES = /^[ \t]*\/\/.*$/gm;
	const DECLARATION = /^\t(?:const|function) ([\w$]+)/;

	// every palette is 4 gradient stops plus the background it was designed for; black ink is the only single-color preset
	const PALETTES = {
		'Ink (black)': { bg: '#ffffff', stops: ['#000000', '#000000', '#000000', '#000000'] },
		Aurora: { bg: DARK_BG, stops: ['#1b2a9c', '#00c6ff', '#7cffcb', '#f7ffd6'] },
		Ember: { bg: DARK_BG, stops: ['#4a0d0d', '#ff3d00', '#ffb300', '#fff4c2'] },
		Ocean: { bg: DARK_BG, stops: ['#031a33', '#0077b6', '#48cae4', '#e0fbfc'] },
		Neon: { bg: DARK_BG, stops: ['#ff00c8', '#7a00ff', '#00e5ff', '#b8ff00'] },
		Forest: { bg: DARK_BG, stops: ['#0f3d1e', '#2e8b3a', '#9be564', '#fff3a8'] },
		Sunset: { bg: DARK_BG, stops: ['#2b1055', '#d53369', '#ff7e5f', '#feb47b'] },
		Candy: { bg: DARK_BG, stops: ['#ff9a9e', '#fad0c4', '#a18cd1', '#fbc2eb'] },
		Glacier: { bg: DARK_BG, stops: ['#1d2b64', '#5b86e5', '#a8e6ff', '#ffffff'] },
		Rainbow: { bg: DARK_BG, stops: ['#ff004c', '#ffd400', '#00e08a', '#3d5afe'] },
	};

	// partial presets, merged over the runtime defaults; color.palette is replaced by the palette's stops and bg
	const GALLERY = {
		'Black hole': {
			shape: 'blackhole',
			params: { a: 0.3, b: 0.4, c: 0.5 },
			count: 14000,
			motion: { swirl: 1.6, spin: 0.15, tilt: 0.45 },
			color: { mode: 'radius', palette: 'Ember' },
			light: { mode: 'dynamic', strength: 1, ambient: 0.45 },
			render: { trail: 0.45 },
		},
		Galaxy: {
			shape: 'galaxy',
			params: { a: 0.4, b: 0.6, c: 0.3 },
			count: 14000,
			motion: { swirl: 0.8, spin: 0.1, tilt: 0.9 },
			color: { mode: 'radius', palette: 'Aurora' },
		},
		Leaf: {
			shape: 'leaf',
			params: { a: 0.5, b: 0.6, c: 0.8 },
			count: 9000,
			motion: { spin: 0.5, tilt: 0.1 },
			color: { mode: 'height', palette: 'Forest' },
		},
		'Ink leaf': {
			shape: 'leaf',
			params: { a: 0.5, b: 0.6, c: 0.8 },
			count: 9000,
			motion: { spin: 0.5, tilt: 0.1 },
			color: { mode: 'height', palette: 'Ink (black)' },
			light: { mode: 'studio', angle: 0.7, height: 0.5, strength: 1, ambient: 0.15 },
			render: { trail: 0, size: 1 },
		},
		Fern: {
			shape: 'fern',
			params: { a: 0.4, b: 0.5, c: 0.5 },
			count: 12000,
			motion: { spin: 0.3, tilt: 0.05 },
			color: { mode: 'height', palette: 'Forest' },
		},
		Sunflower: {
			shape: 'phyllotaxis',
			params: { a: 0.62, b: 0.5, c: 0.15 },
			count: 9000,
			motion: { spin: 0.2, tilt: 0.9, pulse: 0.04 },
			color: { mode: 'radius', palette: 'Ember' },
		},
		Attractor: {
			shape: 'lorenz',
			params: { a: 0.1, b: 0.3, c: 0.5 },
			count: 16000,
			motion: { spin: 0.35, tilt: 0.1 },
			color: { mode: 'index', palette: 'Neon' },
			render: { trail: 0.6 },
		},
		Cube: {
			shape: 'cube',
			params: { a: 0.6, b: 0, c: 0.5 },
			count: 8000,
			motion: { spin: 0.6, tilt: 0.5 },
			color: { mode: 'index', palette: 'Neon' },
			light: { mode: 'studio', angle: 0.6, height: 0.5, strength: 1, ambient: 0.3 },
		},
		Knot: {
			shape: 'torusknot',
			params: { a: 0.33, b: 0.17, c: 0.3 },
			count: 9000,
			motion: { spin: 0.5, tilt: 0.3 },
			color: { mode: 'index', palette: 'Ocean' },
		},
		Mandala: {
			shape: 'mandala',
			params: { a: 0.6, b: 0.5, c: 0.4 },
			count: 12000,
			motion: { spin: 0.15, tilt: 0.1, pulse: 0.03 },
			color: { mode: 'radius', palette: 'Neon' },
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
			color: { mode: 'angle', palette: 'Sunset' },
			light: { mode: 'cursor', strength: 1.2, ambient: 0.25 },
		},
	};

	const stage = document.getElementById('stage');
	const panel = document.getElementById('panel');
	const stats = document.getElementById('stats');
	const toast = document.createElement('div');
	toast.className = 'toast';
	document.body.appendChild(toast);

	let paused = false;
	let noteTimer = 0;
	const syncers = [];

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

	const rand = (min, max) => min + Math.random() * (max - min);
	const pick = (list) => list[Math.floor(Math.random() * list.length)];

	function hslToHex(hue, sat, light) {
		const h = ((hue % 360) + 360) % 360;
		const a = sat * Math.min(light, 1 - light);
		const channel = (k) => {
			const q = (k + h / 30) % 12;
			const v = light - a * Math.max(-1, Math.min(q - 3, 9 - q, 1));
			return Math.round(v * 255).toString(16).padStart(2, '0');
		};
		return '#' + channel(0) + channel(8) + channel(4);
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

	function fromGallery(item) {
		const out = FX.clone(item);
		const palette = PALETTES[out.color.palette];
		delete out.color.palette;
		out.color.stops = palette.stops.slice();
		out.render = Object.assign({ bg: palette.bg }, out.render);
		return out;
	}

	function initialPreset() {
		try {
			return JSON.parse(decodeURIComponent(location.hash.slice(1)));
		} catch (e) {
			return fromGallery(GALLERY['Black hole']);
		}
	}

	const fx = FX.mount(stage, FX.merge({ move: { drag: true, zoom: true, pan: true } }, initialPreset()), { forceMotion: true });

	function applyPreset(patch) {
		// the studio's own navigation settings survive preset changes
		const base = FX.merge(FX.clone(FX.defaults), { move: fx.getPreset().move });
		fx.set(FX.merge(base, patch));
		syncUI();
	}

	function applyPalette(palette) {
		fx.set({ color: { stops: palette.stops }, render: { bg: palette.bg } });
		syncUI();
	}

	function randomPalette() {
		const hue = rand(0, 360);
		const spread = rand(HUE_SPREAD_MIN, HUE_SPREAD_MAX) * (Math.random() < 0.5 ? 1 : -1);
		const sat = rand(SAT_MIN, 1);
		return { bg: DARK_BG, stops: LIGHTNESS_RAMP.map((light, k) => hslToHex(hue + k * spread, sat, light)) };
	}

	// ---------- export: only what the preset uses ----------
	// keep only the values that differ from the runtime defaults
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
		const bg = fx.getPreset().render.bg;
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
				twist: Math.random() < MOD_CHANCE ? rand(-TWIST_RANGE, TWIST_RANGE) : 0,
				noise: Math.random() < MOD_CHANCE ? rand(0, NOISE_MAX) : 0,
			},
			color: { mode: pick(COLOR_MODES) },
		});
		applyPalette(Math.random() < RANDOM_COLOR_CHANCE ? randomPalette() : pick(Object.values(PALETTES)));
	}

	function togglePause() {
		paused = !paused;
		if (paused) fx.pause();
		else fx.play();
	}

	function toggleFullscreen() {
		if (document.fullscreenElement) document.exitFullscreen();
		else document.documentElement.requestFullscreen();
	}

	function toggleUi() {
		document.body.classList.toggle('hide-ui');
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
	const color = (path, label) => ({ path, label, input: { type: 'color' } });
	const number = (path, label) => ({ path, label, input: { type: 'number', step: 1 } });
	const text = (path, label) => ({ path, label, input: { type: 'text', spellcheck: false, title: FORMULA_HINT } });

	const SECTIONS = {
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
			range('motion.tilt', 'Tilt', -1.5, 1.5, 0.05),
			range('motion.swirl', 'Swirl', 0, 4, 0.05),
			range('motion.wave', 'Wave', 0, 0.5, 0.01),
			range('motion.pulse', 'Pulse', 0, 0.3, 0.01),
			range('motion.morph', 'Morph speed', 1, 20, 0.5),
		],
		Color: [
			select('color.mode', 'Color by', COLOR_MODES),
			color('color.stops.0', 'Color 1'),
			color('color.stops.1', 'Color 2'),
			color('color.stops.2', 'Color 3'),
			color('color.stops.3', 'Color 4'),
			color('render.bg', 'Background'),
			check('render.transparent', 'Transparent'),
		],
		Light: [
			select('light.mode', 'Mode', LIGHT_MODES),
			range('light.angle', 'Direction', -3.14, 3.14, 0.02),
			range('light.height', 'Elevation', -1, 1, 0.02),
			range('light.speed', 'Orbit speed', -3, 3, 0.05),
			range('light.strength', 'Strength', 0, 2, 0.05),
			range('light.ambient', 'Ambient', 0, 1, 0.05),
		],
		Move: [check('move.drag', 'Drag orbit'), check('move.zoom', 'Wheel zoom'), check('move.pan', 'Pan (R-drag)')],
		Render: [
			select('render.aspect', 'Aspect', ASPECTS),
			select('render.quality', 'Quality', QUALITIES),
			check('render.auto', 'Auto-adapt'),
			check('render.smooth', 'Smooth dots'),
			range('render.trail', 'Trails', 0, 0.95, 0.01),
			range('render.size', 'Point size', 1, 3, 1),
			range('render.zoom', 'Zoom', 0.5, 2, 0.05),
		],
	};

	function addControl(spec) {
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

	function section(title, children) {
		return el('details', { open: true }, [el('summary', { textContent: title }), ...children]);
	}

	function buildPanel() {
		panel.append(el('h1', { textContent: 'Particle Studio' }));
		panel.append(
			section('Studio', [
				el('div', { className: 'btns' }, [
					btn('Randomize (R)', randomize),
					btn('Pause (Space)', togglePause),
					btn('Fullscreen (F)', toggleFullscreen),
					btn('Hide UI (H)', toggleUi),
				]),
			])
		);
		panel.append(
			section('Gallery', [
				el('div', { className: 'btns' }, Object.keys(GALLERY).map((name) => btn(name, () => applyPreset(fromGallery(GALLERY[name]))))),
			])
		);
		panel.append(
			section('Palettes', [
				el('div', { className: 'btns' }, [
					...Object.keys(PALETTES).map((name) => btn(name, () => applyPalette(PALETTES[name]))),
					btn('Random colors', () => applyPalette(randomPalette())),
				]),
			])
		);
		Object.keys(SECTIONS).forEach((name) => panel.append(section(name, SECTIONS[name].map(addControl))));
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
	}

	const HOTKEYS = { r: randomize, ' ': togglePause, f: toggleFullscreen, h: toggleUi };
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
		stats.textContent = Math.round(s.fps) + ' fps · ' + s.n + ' particles · ' + s.w + '×' + s.h;
	}, STATS_MS);

	buildPanel();
})();