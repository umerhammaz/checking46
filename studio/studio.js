(function () {
	const FX = createParticleFX(createShapes());

	const COLOR_MODES = ['index', 'radius', 'height', 'random'];
	const QUALITIES = ['potato', 'normal', 'ultra'];
	const SEED_MAX = 1e9;
	const NOTE_MS = 1500;
	const STATS_MS = 500;
	const TWIST_RANGE = 2;
	const NOISE_MAX = 0.08;
	const MOD_CHANCE = 0.4;

	// partial presets, merged over the runtime defaults
	const GALLERY = {
		'Black hole': {
			shape: 'blackhole',
			params: { a: 0.3, b: 0.4, c: 0.5 },
			count: 14000,
			motion: { swirl: 1.6, spin: 0.15, tilt: 0.45 },
			color: { mode: 'radius', palette: 'ember' },
			render: { trail: 0.45 },
		},
		Galaxy: {
			shape: 'galaxy',
			params: { a: 0.4, b: 0.6, c: 0.3 },
			count: 14000,
			motion: { swirl: 0.8, spin: 0.1, tilt: 0.9 },
			color: { mode: 'radius', palette: 'aurora' },
		},
		Leaf: {
			shape: 'leaf',
			params: { a: 0.5, b: 0.6, c: 0.8 },
			count: 9000,
			motion: { spin: 0.5, tilt: 0.1 },
			color: { mode: 'height', palette: 'forest' },
		},
		Fern: {
			shape: 'fern',
			params: { a: 0.4, b: 0.5, c: 0.5 },
			count: 12000,
			motion: { spin: 0.3, tilt: 0.05 },
			color: { mode: 'height', palette: 'forest' },
		},
		Sunflower: {
			shape: 'phyllotaxis',
			params: { a: 0.62, b: 0.5, c: 0.15 },
			count: 9000,
			motion: { spin: 0.2, tilt: 0.9, pulse: 0.04 },
			color: { mode: 'radius', palette: 'ember' },
		},
		Attractor: {
			shape: 'lorenz',
			params: { a: 0.1, b: 0.3, c: 0.5 },
			count: 16000,
			motion: { spin: 0.35, tilt: 0.1 },
			color: { mode: 'index', palette: 'neon' },
			render: { trail: 0.6 },
		},
		Cube: {
			shape: 'cube',
			params: { a: 0.6, b: 0, c: 0.5 },
			count: 8000,
			motion: { spin: 0.6, tilt: 0.5 },
			color: { mode: 'index', palette: 'neon' },
		},
		Knot: {
			shape: 'torusknot',
			params: { a: 0.33, b: 0.17, c: 0.3 },
			count: 9000,
			motion: { spin: 0.5, tilt: 0.3 },
			color: { mode: 'index', palette: 'ocean' },
		},
		Mandala: {
			shape: 'mandala',
			params: { a: 0.6, b: 0.5, c: 0.4 },
			count: 12000,
			motion: { spin: 0.15, tilt: 0.1, pulse: 0.03 },
			color: { mode: 'radius', palette: 'neon' },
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

	function note(text) {
		toast.textContent = text;
		toast.classList.add('show');
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => toast.classList.remove('show'), NOTE_MS);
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
		note(message || 'Copied');
	}

	function download(name, text) {
		const link = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/html' })), download: name });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), NOTE_MS);
	}

	function initialPreset() {
		try {
			return JSON.parse(decodeURIComponent(location.hash.slice(1)));
		} catch (e) {
			return GALLERY['Black hole'];
		}
	}

	const fx = FX.mount(stage, initialPreset(), { forceMotion: true });

	function applyPreset(patch) {
		fx.set(FX.merge(FX.clone(FX.defaults), patch));
		syncUI();
	}

	// ---------- export ----------
	function snippet(asComponent) {
		const json = JSON.stringify(fx.getPreset());
		const runtime = 'const SHAPES = (' + createShapes + ')();\nconst ParticleFX = (' + createParticleFX + ')(SHAPES);';
		if (!asComponent) return '<script>\n' + runtime + '\nParticleFX.mount(null, ' + json + ');\n</script>';
		const attr = json.replace(/&/g, '&amp;').replace(/'/g, '&#39;');
		return (
			'<script>\n' + runtime + '\nParticleFX.defineElement();\n</script>\n' +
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
		const pick = (list) => list[Math.floor(Math.random() * list.length)];
		const rand = (min, max) => min + Math.random() * (max - min);
		fx.set({
			seed: Math.floor(Math.random() * SEED_MAX),
			params: { a: Math.random(), b: Math.random(), c: Math.random() },
			mods: {
				twist: Math.random() < MOD_CHANCE ? rand(-TWIST_RANGE, TWIST_RANGE) : 0,
				noise: Math.random() < MOD_CHANCE ? rand(0, NOISE_MAX) : 0,
			},
			color: { palette: pick(Object.keys(FX.palettes)), mode: pick(COLOR_MODES) },
		});
		syncUI();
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

	const SECTIONS = {
		Shape: [
			select('shape', 'Shape', shapeGroups),
			range('params.a', 'Param A', 0, 1, 0.01),
			range('params.b', 'Param B', 0, 1, 0.01),
			range('params.c', 'Param C', 0, 1, 0.01),
			number('seed', 'Seed'),
			range('count', 'Particles', 500, 30000, 500),
		],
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
			select('color.palette', 'Palette', Object.keys(FX.palettes)),
		],
		Render: [
			select('render.quality', 'Quality', QUALITIES),
			check('render.auto', 'Auto-adapt'),
			range('render.trail', 'Trails', 0, 0.95, 0.01),
			range('render.size', 'Point size', 1, 3, 1),
			range('render.zoom', 'Zoom', 0.5, 2, 0.05),
			color('render.bg', 'Background'),
			check('render.transparent', 'Transparent'),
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
				el('div', { className: 'btns' }, Object.keys(GALLERY).map((name) => btn(name, () => applyPreset(GALLERY[name])))),
			])
		);
		Object.keys(SECTIONS).forEach((name) => panel.append(section(name, SECTIONS[name].map(addControl))));
		panel.append(
			section('Export', [
				el('div', { className: 'btns' }, [
					btn('Copy preset JSON', () => copyText(JSON.stringify(fx.getPreset()))),
					btn('Copy share link', () => copyText(location.href.split('#')[0] + '#' + encodeURIComponent(JSON.stringify(fx.getPreset())))),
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
		if (e.target.matches('select, textarea, input[type=number]')) return;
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