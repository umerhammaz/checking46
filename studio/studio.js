(function () {
	const FX = createParticleFX(createShapes());
	let IMPORTERS =
		typeof createShapeImporters === 'function'
			? createShapeImporters()
			: {
					encodeCloud: () => '',
					fromText: () => null,
					fromSvg: () => Promise.resolve(null),
					fromImage: () => Promise.resolve(null),
					fromMeshFile: () => Promise.resolve(null),
					fromStrokes: () => null,
			  };
	if (typeof createShapeImporters !== 'function') {
		const impScript = document.createElement('script');
		impScript.src = 'shapes/importers.js?v=1.06';
		impScript.onload = () => {
			if (typeof createShapeImporters === 'function') IMPORTERS = createShapeImporters();
		};
		document.head.appendChild(impScript);
	}

	const COLOR_MODES = ['index', 'radius', 'height', 'angle', 'random'];
	const QUALITIES = ['potato', 'normal', 'ultra'];
	const PARTICLE_STYLES = ['soft', 'halftone', 'crisp', 'cross'];
	const ASPECTS = ['fill', '1:1', '4:5', '16:9', '9:16', '21:9'];
	const GUIDE_MODES = ['off', 'center', 'thirds', 'golden', 'margins', 'grid'];
	const SAFE_MARGINS = [0, 0.05, 0.08, 0.1, 0.12];
	const TABS = ['Create', 'Arrange', 'Look', 'Light', 'Motion', 'Export'];
	const LIGHT_SUBTABS = ['Rig', 'Optics', 'Animate', 'FX', 'Presets'];
	const EMITTER_TYPES = ['dir', 'point', 'spot', 'strip', 'ring', 'scan'];
	const LIGHT_MOTIONS = ['static', 'orbit', 'lissajous', 'pendulum', 'helix', 'scan', 'drift', 'cursor'];
	const DIFFUSE_MODELS = ['wrap', 'lambert', 'oren', 'minnaert', 'toon'];
	const TONE_MAPS = ['aces', 'reinhard', 'linear', 'highkey', 'chiaroscuro', 'solarize'];
	const NORMAL_MODES = ['auto', 'density', 'radial', 'dome', 'cylindrical', 'planar'];
	const GOBO_TYPES = ['off', 'venetian', 'spokes', 'ripples', 'grid', 'moire', 'caustics'];
	const LFO_WAVES = ['sine', 'tri', 'saw', 'rsaw', 'square', 'flicker', 'heartbeat', 'lightning'];
	const LFO_TARGETS = ['exposure', 'yaw', 'rim', 'specular', 'sky', 'solarize', 'goboPhase', 'keyInt', 'keyEl', 'scanOff', 'allInt'];
	const SOURCES = ['Library', 'SVG', 'Text', 'Image', 'Mesh', 'Draw', 'Formula', 'SDF'];
	const STORAGE_KEY = 'particle_studio_projects_v1';

	const SEED_MAX = 1e9;
	const NOTE_MS = 1700;
	const HUD_MS = 1100;
	const STATS_MS = 500;
	const FRAME_PADDING = 28;
	const POS_LIMIT = 1.2;
	const Z_LIMIT = 2.0;
	const ZOOM_MIN = 0.2;
	const ZOOM_MAX = 4;
	const TILT_LIMIT = 1.5;
	const ORBIT_SENS = 0.008;
	const WHEEL_SENS = 0.0012;
	const SNAP_THRESHOLD = 0.016;
	const HOLD_DELAY_MS = 180;
	const DETENT_MS = 95;
	const HISTORY_MAX = 100;
	const SHARE_HASH_MAX = 8192;
	const ATTR_PRESET_MAX = 1536;
	const MAX_HASH_BYTES = 524288;
	const EXTERNAL_PRESET_FILE = 'particle-preset.json';
	const CLOUD_SHAPES = new Set(['mask', 'strokes', 'mesh', 'cloud']);
	const isCloudShape = (name) => CLOUD_SHAPES.has(name);
	const isCustomShape = (name) => name === 'formula' || name === 'sdf' || CLOUD_SHAPES.has(name);
	const LUMA_R = 0.299;
	const LUMA_G = 0.587;
	const LUMA_B = 0.114;
	const TONE_STEPS = [0, 0.34, 0.68, 1];
	const COMMENT_LINES = /^[ \t]*\/\/.*$/gm;
	const DECLARATION = /^\t(?:const|function) ([\w$]+)/;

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

	function mkEmit(o) {
		return Object.assign(
			{ type: 'dir', on: true, solo: false, az: 0.6, el: 0.5, x: 0.8, y: 0.8, z: 1.4, intensity: 1, wrap: 0.35, spec: 1, radius: 2.2, cone: 0.6, soft: 0.35, span: 0.8, thick: 0.18, motion: 'static', rate: 0.2, rateY: 0.35, amp: 0.45, ampY: 0.3, phase: 0 },
			o || {}
		);
	}

	const LIGHT_PRESETS = {
		Rembrandt: {
			group: 'Studio',
			on: true, exposure: 1.05, sky: 0.14, ground: 0.08, rim: 0.75, specular: 0.65, specPower: 18, diffuse: 'wrap', toneMap: 'aces',
			rig: [mkEmit({ az: 0.78, el: 0.58, intensity: 1.3, wrap: 0.28 }), mkEmit({ az: -1.65, el: 0.2, intensity: 0.28, wrap: 0.7, spec: 0.2 })],
		},
		Paramount: {
			group: 'Studio',
			on: true, exposure: 1.05, sky: 0.3, ground: 0.22, rim: 0.4, specular: 0.45, specPower: 14, diffuse: 'wrap', toneMap: 'aces',
			rig: [mkEmit({ az: 0.02, el: 0.75, intensity: 1.15, wrap: 0.45 }), mkEmit({ az: 0, el: -0.55, intensity: 0.45, wrap: 0.8, spec: 0.15 })],
		},
		'Noir Split': {
			group: 'Studio',
			on: true, exposure: 1.15, sky: 0.05, ground: 0.02, rim: 0.95, rimPower: 3, specular: 0.85, specPower: 28, diffuse: 'lambert', toneMap: 'chiaroscuro',
			rig: [mkEmit({ az: 1.55, el: 0.12, intensity: 1.6, wrap: 0.05 }), mkEmit({ az: -1.5, el: 0, intensity: -0.35, wrap: 0.5, spec: 0 })],
		},
		'Ring Beauty': {
			group: 'Studio',
			on: true, exposure: 1.0, sky: 0.26, ground: 0.18, rim: 0.5, specular: 0.9, specPower: 24, diffuse: 'wrap', toneMap: 'aces',
			rig: [mkEmit({ type: 'ring', az: 0.1, el: 0.25, intensity: 1.25, wrap: 0.55, span: 1.1 })],
		},
		'Chiaroscuro Cutter': {
			group: 'Studio',
			on: true, exposure: 1.25, sky: 0.12, ground: 0.04, rim: 0.85, specular: 0.7, specPower: 22, diffuse: 'oren', roughness: 0.7, toneMap: 'chiaroscuro',
			rig: [mkEmit({ az: 0.95, el: 0.65, intensity: 1.65, wrap: 0.2 }), mkEmit({ az: -0.8, el: -0.2, intensity: -0.75, wrap: 0.4, spec: 0 })],
		},
		'Gallery Soft': {
			group: 'Studio',
			on: true, exposure: 1.0, sky: 0.42, ground: 0.3, rim: 0.3, specular: 0.22, diffuse: 'oren', roughness: 0.85, toneMap: 'reinhard',
			rig: [mkEmit({ az: 0.45, el: 0.48, intensity: 0.95, wrap: 0.72 }), mkEmit({ az: -1.4, el: 0.3, intensity: 0.45, wrap: 0.85, spec: 0.1 })],
		},
		'Venetian Blinds': {
			group: 'Cinematic',
			on: true, exposure: 1.2, sky: 0.08, ground: 0.04, rim: 0.55, specular: 0.6, toneMap: 'chiaroscuro',
			gobo: { type: 'venetian', scale: 5.5, angle: 0.35, sharp: 0.78, speed: 0.12, phase: 0, strength: 0.88 },
			rig: [mkEmit({ az: 0.9, el: 0.45, intensity: 1.55, wrap: 0.2 })],
		},
		'Cathedral Spot': {
			group: 'Cinematic',
			on: true, exposure: 1.15, sky: 0.06, ground: 0.02, rim: 0.65, specular: 0.75, bloomThresh: 0.85, bloomBoost: 0.65, fog: 0.35, toneMap: 'aces',
			rig: [mkEmit({ type: 'spot', x: 0.35, y: 1.5, z: 1.3, intensity: 2.2, radius: 3.4, cone: 0.52, soft: 0.45 })],
		},
		'Chrome Strips': {
			group: 'Cinematic',
			on: true, exposure: 1.1, sky: 0.1, ground: 0.06, rim: 0.9, specular: 1.45, specPower: 42, aniso: 0.65, bloomThresh: 0.95, bloomBoost: 0.55, toneMap: 'aces',
			rig: [
				mkEmit({ type: 'strip', az: 1.1, el: 0.5, intensity: 1.25, span: 1.4, spec: 1.5 }),
				mkEmit({ type: 'strip', az: -1.15, el: -0.25, intensity: 0.95, span: 1.3, spec: 1.4 }),
			],
		},
		'Water Caustics': {
			group: 'Cinematic',
			on: true, exposure: 1.15, sky: 0.18, ground: 0.08, rim: 0.5, specular: 0.8, bloomThresh: 0.9, bloomBoost: 0.45, toneMap: 'aces',
			gobo: { type: 'caustics', scale: 3.6, angle: 0.2, sharp: 0.62, speed: 0.28, phase: 0, strength: 0.82 },
			rig: [mkEmit({ az: 0.2, el: 0.82, intensity: 1.4, wrap: 0.4 })],
		},
		'Eclipse Rim': {
			group: 'Cinematic',
			on: true, exposure: 1.15, sky: 0.05, ground: 0.03, rim: 1.65, rimPower: 2.8, sss: 1.1, specular: 0.75, bloomThresh: 0.9, bloomBoost: 0.7, toneMap: 'aces',
			rig: [mkEmit({ az: 2.9, el: 0.25, intensity: 1.1, wrap: 0.2 })],
		},
		'Darkroom Solarize': {
			group: 'Cinematic',
			on: true, exposure: 1.35, sky: 0.18, ground: 0.12, rim: 0.8, specular: 0.9, specPower: 16, toneMap: 'solarize', solarize: 0.66,
			rig: [mkEmit({ az: 0.7, el: 0.55, intensity: 1.45, wrap: 0.3 }), mkEmit({ az: -1.8, el: 0.3, intensity: 0.55, wrap: 0.5 })],
		},
		'Blueprint Cel': {
			group: 'Cinematic',
			on: true, exposure: 1.05, sky: 0.16, ground: 0.08, rim: 0.9, rimPower: 3.2, rimInvert: true, diffuse: 'toon', toonSteps: 4, toonSoft: 0.06, specular: 0.2, toneMap: 'linear',
			rig: [mkEmit({ az: 0.85, el: 0.6, intensity: 1.2, wrap: 0.15 })],
		},
		'Twin Suns': {
			group: 'Kinetic',
			on: true, exposure: 1.05, sky: 0.12, ground: 0.06, rim: 0.65, specular: 0.9, specPower: 26, bloomThresh: 0.92, bloomBoost: 0.5, toneMap: 'aces',
			rig: [
				mkEmit({ az: 0, el: 0.4, intensity: 1.25, motion: 'orbit', rate: 0.22, rateY: 0.44, ampY: 0.35 }),
				mkEmit({ az: 3.14, el: -0.25, intensity: 0.85, motion: 'orbit', rate: -0.18, rateY: 0.36, ampY: 0.3 }),
			],
		},
		'Laser Scanner': {
			group: 'Kinetic',
			on: true, exposure: 1.15, sky: 0.14, ground: 0.08, rim: 0.45, bloomThresh: 0.82, bloomBoost: 0.95, toneMap: 'aces',
			rig: [
				mkEmit({ az: 0.5, el: 0.5, intensity: 0.55, wrap: 0.6, spec: 0.2 }),
				mkEmit({ type: 'scan', az: 0, el: 0.98, intensity: 1.85, thick: 0.14, motion: 'scan', rate: 0.32, amp: 0.6 }),
			],
		},
		'Neon Flicker': {
			group: 'Kinetic',
			on: true, exposure: 1.05, sky: 0.08, ground: 0.04, rim: 0.9, specular: 0.85, bloomThresh: 0.88, bloomBoost: 0.65, toneMap: 'chiaroscuro',
			rig: [mkEmit({ type: 'strip', az: 0.8, el: 0.35, intensity: 1.4, span: 1.2 }), mkEmit({ az: -1.7, el: 0.4, intensity: 0.35 })],
			lfos: [{ target: 'keyInt', wave: 'flicker', rate: 0.65, depth: 0.75, phase: 0 }],
		},
		'Lissajous Fireflies': {
			group: 'Kinetic',
			on: true, exposure: 1.15, sky: 0.08, ground: 0.04, rim: 0.4, specular: 1.1, specPower: 30, bloomThresh: 0.84, bloomBoost: 0.85, toneMap: 'aces',
			rig: [
				mkEmit({ type: 'point', x: 0, y: 0, z: 1.1, intensity: 1.8, radius: 2.0, motion: 'lissajous', rate: 0.25, rateY: 0.37, amp: 1.2, ampY: 1.0 }),
				mkEmit({ type: 'point', x: 0, y: 0, z: 0.9, intensity: 1.5, radius: 1.8, motion: 'lissajous', rate: -0.31, rateY: 0.22, amp: 1.1, ampY: 1.1, phase: 1.6 }),
			],
		},
		'Strobe Shutter': {
			group: 'Kinetic',
			on: true, exposure: 1.0, sky: 0.05, ground: 0.03, rim: 0.8, specular: 0.95, bloomThresh: 0.85, bloomBoost: 0.75, toneMap: 'chiaroscuro',
			rig: [mkEmit({ az: 0.6, el: 0.4, intensity: 1.5, motion: 'pendulum', rate: 0.5, amp: 1.4 })],
			lfos: [{ target: 'exposure', wave: 'square', rate: 2.0, depth: 0.65, phase: 0 }],
		},
		'Cursor Torch': {
			group: 'Kinetic',
			on: true, exposure: 1.1, sky: 0.1, ground: 0.05, rim: 0.7, specular: 0.9, specPower: 26, bloomThresh: 0.9, bloomBoost: 0.5, toneMap: 'aces',
			rig: [
				mkEmit({ type: 'point', z: 1.25, intensity: 1.9, radius: 2.3, motion: 'cursor' }),
				mkEmit({ az: -1.8, el: 0.4, intensity: 0.25, wrap: 0.7, spec: 0.1 }),
			],
		},
		'Breathing Core': {
			group: 'Kinetic',
			on: true, exposure: 1.0, sky: 0.1, ground: 0.06, rim: 0.65, sss: 0.9, bloomThresh: 0.85, bloomBoost: 0.7, toneMap: 'aces',
			rig: [mkEmit({ type: 'point', x: 0, y: 0, z: 0.15, intensity: 1.6, radius: 1.9, wrap: 0.8 }), mkEmit({ az: 0.5, el: 0.7, intensity: 0.55 })],
			lfos: [{ target: 'keyInt', wave: 'heartbeat', rate: 0.45, depth: 0.7, phase: 0 }],
		},
	};

	const LIGHT_SHADER_SNIPPETS = {
		'Zebra Contour': 'lit * (0.55 + 0.45 * sin((nx * 6 + ny * 6) * PI + t * 2))',
		'Interference Waves': 'lit * (0.5 + 0.5 * sin(x * 12 + t * 3) * cos(y * 12 - t * 2))',
		'Pulse Rings': 'lit + 0.65 * pow(sin(sqrt(x * x + y * y) * 14 - t * 4) * 0.5 + 0.5, 4)',
		'Rim Posterize': 'floor(clamp(lit, 0, 1) * 5) / 5 + pow(1 - abs(nz), 3) * 0.6',
		'Height Glow': 'lit * mix(0.25, 1.45, smoothstep(-0.9, 0.9, y))',
		Crosshatch: 'lit * clamp(abs(sin((x + y) * 18)) + abs(sin((x - y) * 18)), 0.15, 1.2)',
	};

	const FORMULA_SNIPPETS = {
		'Klein Bottle': {
			x: '0.35*(2+cos(v*TAU))*cos(u*TAU)',
			y: '0.35*sin(v*TAU)*cos(u*PI)',
			z: '0.35*(2+cos(v*TAU))*sin(u*TAU)',
		},
		'Mobius Strip': {
			x: '(0.85+0.3*(v-0.5)*cos(u*PI))*cos(u*TAU)',
			y: '0.3*(v-0.5)*sin(u*PI)',
			z: '(0.85+0.3*(v-0.5)*cos(u*PI))*sin(u*TAU)',
		},
		'Enneper Surface': {
			x: '0.3*((u*2-1)-(pow(u*2-1,3)/3)+(u*2-1)*pow(v*2-1,2))',
			y: '0.3*(pow(u*2-1,2)-pow(v*2-1,2))',
			z: '0.3*((v*2-1)-(pow(v*2-1,3)/3)+(v*2-1)*pow(u*2-1,2))',
		},
		Seashell: {
			x: '0.55*(1-u)*cos(6*PI*u)*(1+cos(v*TAU))',
			y: '0.9*u-0.45+0.25*(1-u)*sin(v*TAU)',
			z: '0.55*(1-u)*sin(6*PI*u)*(1+cos(v*TAU))',
		},
		'Hyperbolic Saddle': {
			x: '(u*2-1)*0.95',
			y: '0.5*(pow(u*2-1,2)-pow(v*2-1,2))',
			z: '(v*2-1)*0.95',
		},
		Superellipsoid: {
			x: 'sign(cos(u*TAU))*pow(abs(cos(u*TAU)),0.4+a)*pow(abs(sin(v*PI)),0.4+b)',
			y: 'sign(cos(v*PI))*pow(abs(cos(v*PI)),0.4+b)',
			z: 'sign(sin(u*TAU))*pow(abs(sin(u*TAU)),0.4+a)*pow(abs(sin(v*PI)),0.4+b)',
		},
	};

	const SDF_SNIPPETS = {
		Gyroid: 'sin(x*4)*cos(y*4)+sin(y*4)*cos(z*4)+sin(z*4)*cos(x*4)',
		'Schwarz P': 'cos(x*4.5)+cos(y*4.5)+cos(z*4.5)+(a-0.5)',
		Metaballs: 'min(hypot(x-0.45,y,z)-0.55,hypot(x+0.45,y,z)-0.55)-0.08*sin(y*8)',
		'Swiss Lattice': 'max(abs(x)-0.85,max(abs(y)-0.85,abs(z)-0.85))+0.18*(cos(x*7)+cos(y*7)+cos(z*7))',
		'Hollow Torus': 'hypot(hypot(x,z)-0.72,y)-0.28-(a-0.5)*0.15',
	};

	const GALLERY = {
		'Black hole': {
			shape: 'blackhole',
			params: { a: 0.3, b: 0.4, c: 0.5 },
			count: 14000,
			motion: { swirl: 1.6, spin: 0.15, tilt: 0.45 },
			color: { mode: 'radius', palette: 'Silver' },
			light: LIGHT_PRESETS.Rembrandt,
			render: { trail: 0.45 },
		},
		'Half eclipse': {
			shape: 'blackhole',
			params: { a: 0.25, b: 0.45, c: 0.35 },
			count: 14000,
			mods: { cut: 0.5, cutAngle: 0 },
			motion: { swirl: 1.2, spin: 0.1, tilt: 0.5 },
			color: { mode: 'radius', palette: 'Noir' },
			light: LIGHT_PRESETS['Noir Split'],
			render: { trail: 0.4, zoom: 1.35, x: -0.35, y: 0 },
		},
		Gyroid: {
			shape: 'gyroid',
			params: { a: 0.45, b: 0.5, c: 0.8 },
			count: 14000,
			motion: { spin: 0.28, tilt: 0.35 },
			color: { mode: 'height', palette: 'Silver' },
			light: LIGHT_PRESETS.Rembrandt,
			render: { style: 'halftone', size: 2 },
		},
		Colonnade: {
			shape: 'arch',
			params: { a: 0.6, b: 0.65, c: 0.3 },
			count: 12000,
			motion: { spin: 0.22, tilt: 0.15 },
			color: { mode: 'height', palette: 'Paper' },
			light: LIGHT_PRESETS['Gallery Soft'],
			render: { style: 'crisp', trail: 0.1 },
		},
		Terrain: {
			shape: 'terrain',
			params: { a: 0.45, b: 0.6, c: 0.5 },
			count: 13000,
			motion: { spin: 0.18, tilt: 0.55 },
			color: { mode: 'height', palette: 'Noir' },
			light: LIGHT_PRESETS.Rembrandt,
			render: { links: 0.35 },
		},
		Aizawa: {
			shape: 'aizawa',
			params: { a: 0.5, b: 0.5, c: 0.2 },
			count: 15000,
			motion: { spin: 0.35, tilt: 0.35 },
			color: { mode: 'index', palette: 'White' },
			light: LIGHT_PRESETS['Eclipse Rim'],
			render: { trail: 0.5 },
		},
		Mobius: {
			shape: 'mobius',
			params: { a: 0.55, b: 0.25, c: 0.5 },
			count: 12000,
			motion: { spin: 0.32, tilt: 0.4 },
			color: { mode: 'angle', palette: 'Silver' },
			light: LIGHT_PRESETS.Rembrandt,
		},
		'Ink leaf': {
			shape: 'leaf',
			params: { a: 0.5, b: 0.6, c: 0.8 },
			count: 10000,
			motion: { spin: 0.45, tilt: 0.1 },
			color: { mode: 'height', palette: 'Ink' },
			light: LIGHT_PRESETS['Gallery Soft'],
			render: { trail: 0, size: 1 },
		},
	};

	const ICONS = {
		move: '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>',
		orbit: '<circle cx="12" cy="12" r="8"/><ellipse cx="12" cy="12" rx="8" ry="3.2"/><path d="M12 4v16"/>',
		draw: '<path d="M4 20l4.5-1.2L19 8.3 15.7 5 5.2 15.5 4 20z"/>',
		slice: '<path d="M4 20L20 4"/><circle cx="7" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>',
		light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
		guides: '<path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
		snap: '<path d="M6 4v7a6 6 0 0 0 12 0V4M6 7h3M15 7h3"/>',
		center: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
		bounds: '<rect x="4" y="4" width="16" height="16" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="1.5"/>',
		hide: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>',
		lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
		alignL: '<path d="M4 3v18M8 7h10v3H8zM8 14h7v3H8z"/>',
		alignCH: '<path d="M12 3v18M6 7h12v3H6zM8 14h8v3H8z"/>',
		alignR: '<path d="M20 3v18M6 7h10v3H6zM9 14h7v3H9z"/>',
		alignT: '<path d="M3 4h18M7 8h3v10H7zM14 8h3v7h-3z"/>',
		alignCV: '<path d="M3 12h18M7 6h3v12H7zM14 8h3v8h-3z"/>',
		alignB: '<path d="M3 20h18M7 6h3v10H7zM14 9h3v7h-3z"/>',
	};

	const studio = {
		aspect: 'fill',
		tool: 'move',
		wheelZoom: true,
		guideMode: 'off',
		snap: true,
		posLocked: false,
		alignRef: 'bounds',
		safeMargin: 0,
		arrowMode: 'screen',
		showBounds: false,
		activeTab: 'Create',
		sourceTab: 'Library',
		lightSubTab: 'Rig',
		selectedLight: 0,
		exportMode: 'inline',
		cloudBudget: 9000,
		loopSec: 4,
		drawSym: 1,
		drawLathe: false,
		drawThick: 0.05,
		textOpts: { text: 'MONO\nSTUDIO', font: 'system-ui, sans-serif', weight: '700', mode: 'fill', depth: 0.22, tracking: 0, curve: 0 },
		svgOpts: { markup: '', mode: 'fill', depth: 0.18 },
		imgOpts: { file: null, mode: 'stipple', depth: 0.45, threshold: 0.12, invert: false },
	};

	const topbar = document.getElementById('topbar');
	const rail = document.getElementById('rail');
	const stage = document.getElementById('stage');
	const panel = document.getElementById('panel');
	const stats = document.getElementById('stats');

	const snapSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	snapSvg.setAttribute('class', 'snap-overlay');
	snapSvg.setAttribute('viewBox', '0 0 1000 1000');
	snapSvg.setAttribute('preserveAspectRatio', 'none');

	const drawCanvas = el('canvas', { className: 'draw-overlay' });
	const drawCtx = drawCanvas.getContext('2d');
	const coordHud = el('div', { className: 'coord-hud' });
	const dropVeil = el('div', { className: 'drop-veil', textContent: 'Drop SVG · Image · OBJ / STL · Preset JSON' });
	const frame = el('div', { className: 'frame' }, [snapSvg, drawCanvas, coordHud]);
	stage.append(frame, dropVeil);

	const toast = el('div', { className: 'toast' });
	document.body.append(toast);

	let paused = false;
	let noteTimer = 0;
	let hudTimer = 0;
	let grab = null;
	let strokes = [];
	let activeStroke = null;
	let activeSnap = { x: null, y: null, center: false, slice: null };
	let snapClearTimer = 0;
	const syncers = [];
	const studioSyncers = [];
	const tabPanes = {};
	const tabBtns = {};
	const sourcePanes = {};
	const sourceBtns = {};
	const lightSubPanes = {};
	const lightSubBtns = {};
	let matcapCtx = null;
	let matcapImg = null;

	let history = [];
	let histIdx = -1;
	let histDebounce = 0;
	let suppressingHist = false;
	const cloudPool = [];
	const cloudIds = new Map();
	let dragDepth = 0;
	let recording = false;
	let lastLibShape = 'blackhole';

	function el(tag, props, children) {
		const node = Object.assign(document.createElement(tag), props);
		if (children) node.append(...children);
		return node;
	}

	function iconSvg(name) {
		return '<svg viewBox="0 0 24 24">' + (ICONS[name] || '') + '</svg>';
	}

	function btn(label, onClick, extra) {
		return el('button', Object.assign({
			textContent: label,
			onclick(e) {
				e.currentTarget.blur();
				onClick();
			},
		}, extra || {}));
	}

	function iconBtn(name, title, onClick, cls) {
		return el('button', {
			className: cls || 'rail-btn',
			title,
			innerHTML: iconSvg(name),
			onclick(e) {
				e.currentTarget.blur();
				onClick();
			},
		});
	}

	function nest(path, value) {
		return path.split('.').reduceRight((acc, key) => ({ [key]: acc }), value);
	}

	function get(obj, path) {
		return path.split('.').reduce((o, key) => (o ? o[key] : undefined), obj);
	}

	function clamp(v, lo, hi) {
		return Math.max(lo, Math.min(hi, v));
	}

	function round3(v) {
		return Math.round(v * 1000) / 1000;
	}

	function round2(v) {
		return Math.round(v * 100) / 100;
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

	function downloadBlob(name, blob) {
		const link = el('a', { href: URL.createObjectURL(blob), download: name });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), NOTE_MS);
		note('Downloaded · ' + (blob.size / 1024).toFixed(1) + ' KB');
	}

	function downloadText(name, text, mime) {
		downloadBlob(name, new Blob([text], { type: mime || 'text/plain' }));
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

	function bytesToB64u(bytes) {
		let bin = '';
		for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
		return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	}

	function b64uToBytes(str) {
		const clean = str.replace(/-/g, '+').replace(/_/g, '/');
		const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
		const bin = atob(clean + pad);
		const out = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	}

	async function streamCollect(stream, maxBytes) {
		const reader = stream.getReader();
		const chunks = [];
		let total = 0;
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				reader.cancel();
				throw new Error('Payload exceeds safety limit');
			}
			chunks.push(value);
		}
		const out = new Uint8Array(total);
		let off = 0;
		for (let i = 0; i < chunks.length; i++) {
			out.set(chunks[i], off);
			off += chunks[i].byteLength;
		}
		return out;
	}

	async function encodeShareHash(presetObj) {
		const json = JSON.stringify(presetObj);
		const plain = encodeURIComponent(json);
		if (typeof CompressionStream === 'function') {
			try {
				const cs = new CompressionStream('deflate-raw');
				const writer = cs.writable.getWriter();
				writer.write(new TextEncoder().encode(json));
				writer.close();
				const compressed = await streamCollect(cs.readable, MAX_HASH_BYTES);
				const zipped = 'z1:' + bytesToB64u(compressed);
				if (zipped.length < plain.length) return zipped;
			} catch (e) {}
		}
		return plain;
	}

	async function decodeCompressedHash(rawHash) {
		if (typeof DecompressionStream !== 'function') return null;
		const body = rawHash.slice(3);
		if (!body || body.length > MAX_HASH_BYTES) return null;
		const ds = new DecompressionStream('deflate-raw');
		const writer = ds.writable.getWriter();
		writer.write(b64uToBytes(body));
		writer.close();
		const bytes = await streamCollect(ds.readable, MAX_HASH_BYTES);
		return sanitizePreset(JSON.parse(new TextDecoder().decode(bytes)));
	}

	function initialPreset() {
		const raw = location.hash.slice(1);
		if (!raw || raw.startsWith('z1:')) return fromGallery(GALLERY['Black hole']);
		try {
			return sanitizePreset(JSON.parse(decodeURIComponent(raw)));
		} catch (e) {
			return fromGallery(GALLERY['Black hole']);
		}
	}

	function aspectOf(name) {
		const parts = String(name).split(':');
		const ratio = parts[0] / parts[1];
		return ratio > 0 && isFinite(ratio) ? ratio : 0;
	}

	function layoutFrame() {
		const ratio = aspectOf(studio.aspect);
		frame.classList.toggle('boxed', ratio > 0);
		if (!ratio) {
			frame.style.width = '100%';
			frame.style.height = '100%';
		} else {
			const maxW = Math.max(64, stage.clientWidth - FRAME_PADDING * 2);
			const maxH = Math.max(64, stage.clientHeight - FRAME_PADDING * 2);
			let w = maxW;
			let h = maxH;
			if (w / h > ratio) w = h * ratio;
			else h = w / ratio;
			frame.style.width = Math.round(w) + 'px';
			frame.style.height = Math.round(h) + 'px';
		}
		drawCanvas.width = Math.max(1, frame.clientWidth);
		drawCanvas.height = Math.max(1, frame.clientHeight);
		renderDrawPreview();
		renderOverlay();
	}

	layoutFrame();
	const fx = FX.mount(frame, initialPreset(), { forceMotion: true });

	function packHistory(preset) {
		if (preset.cloud) {
			let id = cloudIds.get(preset.cloud);
			if (id === undefined) {
				id = cloudPool.length;
				cloudPool.push(preset.cloud);
				cloudIds.set(preset.cloud, id);
			}
			preset.cloud = id;
		}
		return JSON.stringify(preset);
	}

	function unpackHistory(raw) {
		const preset = JSON.parse(raw);
		if (typeof preset.cloud === 'number') preset.cloud = cloudPool[preset.cloud] || '';
		return preset;
	}

	function recordHistory(immediate) {
		if (suppressingHist) return;
		const commit = () => {
			const snap = packHistory(fx.getPreset());
			if (histIdx >= 0 && history[histIdx] === snap) return;
			history = history.slice(0, histIdx + 1);
			history.push(snap);
			if (history.length > HISTORY_MAX) history.shift();
			histIdx = history.length - 1;
			syncStudioUI();
		};
		clearTimeout(histDebounce);
		if (immediate) commit();
		else histDebounce = setTimeout(commit, 320);
	}

	function restoreHistory(label) {
		suppressingHist = true;
		fx.set(unpackHistory(history[histIdx]));
		suppressingHist = false;
		syncUI();
		renderOverlay();
		syncStudioUI();
		note(label);
	}

	function undo() {
		if (histIdx <= 0) return;
		histIdx--;
		restoreHistory('Undo');
	}

	function redo() {
		if (histIdx >= history.length - 1) return;
		histIdx++;
		restoreHistory('Redo');
	}

	function prepareStage(kind, forcePose) {
		const p = fx.getPreset();
		const patch = {};
		if (kind === 'draw') {
			fx.resetYaw();
			return {
				motion: { swirl: 0, wave: 0, pulse: 0, yaw: 0, tilt: 0, spin: 0 },
				render: { x: 0, y: 0, z: 0, zoom: 1, trail: 0 },
				mods: { cut: 0 },
			};
		}
		if (kind === 'flat') {
			if (forcePose || !isCloudShape(p.shape) || Math.abs(p.motion.swirl) > 0.01) {
				fx.resetYaw();
				patch.motion = { swirl: 0, wave: 0, pulse: 0, yaw: 0, tilt: 0, spin: 0.12 };
				patch.render = { trail: 0.12 };
				patch.mods = { cut: 0 };
			}
			return patch;
		}
		if (Math.abs(p.motion.swirl) > 0.01) patch.motion = { swirl: 0 };
		if (p.mods.cut > 0) patch.mods = { cut: 0 };
		return patch;
	}

	function updateScene(patch, immediateHist) {
		const prev = fx.getPreset();
		if (prev.shape === 'blackhole' && patch.shape && patch.shape !== 'blackhole' && !(patch.motion && 'swirl' in patch.motion)) {
			patch = FX.merge({ motion: { swirl: 0 } }, patch);
		}
		fx.set(patch);
		const cur = fx.getPreset().shape;
		if (!isCustomShape(cur)) lastLibShape = cur;
		syncUI();
		renderOverlay();
		recordHistory(!!immediateHist);
	}

	function applyPreset(patch) {
		strokes = [];
		renderDrawPreview();
		fx.resetYaw();
		updateScene(FX.merge(FX.clone(FX.defaults), sanitizePreset(patch)), true);
	}

	function applyPalette(palette) {
		updateScene({ color: { stops: palette.stops }, render: { bg: palette.bg } }, true);
	}

	function randomMonochrome() {
		const lightBg = Math.random() < 0.35;
		const bg = lightBg ? Math.round(rand(235, 255)) : Math.round(rand(0, 22));
		const lo = lightBg ? Math.round(rand(0, 35)) : Math.round(rand(35, 85));
		const hi = lightBg ? Math.round(rand(115, 175)) : Math.round(rand(220, 255));
		return { bg: grayToHex(bg), stops: TONE_STEPS.map((t) => grayToHex(lo + (hi - lo) * t)) };
	}

	function invertTones() {
		const p = fx.getPreset();
		updateScene({
			color: { stops: p.color.stops.map((hex) => grayToHex(255 - hexToGray(hex))) },
			render: { bg: grayToHex(255 - hexToGray(p.render.bg)) },
		}, true);
	}

	function resetFraming() {
		fx.resetYaw();
		updateScene({
			render: studio.posLocked ? { zoom: 1 } : { x: 0, y: 0, z: 0, zoom: 1 },
			motion: { yaw: 0, tilt: FX.defaults.motion.tilt },
			mods: { cut: 0, cutAngle: 0 },
		}, true);
		showHud(true);
		note(studio.posLocked ? 'View reset (position locked)' : 'Framing reset');
	}

	function getRefOffset() {
		const p = fx.getPreset();
		if (studio.alignRef !== 'bounds') return { dx: 0, dy: 0, hw: 0, hh: 0 };
		const b = fx.bounds();
		if (b.empty) return { dx: 0, dy: 0, hw: 0, hh: 0 };
		return { dx: b.cx - p.render.x, dy: b.cy - p.render.y, hw: b.w * 0.5, hh: b.h * 0.5 };
	}

	function alignAction(axis, target) {
		if (studio.posLocked) {
			note('Position locked (P)');
			return;
		}
		const p = fx.getPreset();
		const ref = getRefOffset();
		const edge = 0.5 - studio.safeMargin;
		let nextX = p.render.x;
		let nextY = p.render.y;
		if (axis === 'x' || axis === 'both') {
			if (target === 'center') nextX = -ref.dx;
			else if (target === 'left') nextX = -edge + ref.hw - ref.dx;
			else if (target === 'right') nextX = edge - ref.hw - ref.dx;
		}
		if (axis === 'y' || axis === 'both') {
			if (target === 'center') nextY = -ref.dy;
			else if (target === 'top') nextY = -edge + ref.hh - ref.dy;
			else if (target === 'bottom') nextY = edge - ref.hh - ref.dy;
		}
		nextX = round3(clamp(nextX, -POS_LIMIT, POS_LIMIT));
		nextY = round3(clamp(nextY, -POS_LIMIT, POS_LIMIT));
		updateScene({ render: { x: nextX, y: nextY } }, true);
		flashSnap({
			x: axis === 'y' ? null : target === 'center' ? 0 : target === 'left' ? -edge : edge,
			y: axis === 'x' ? null : target === 'center' ? 0 : target === 'top' ? -edge : edge,
			center: target === 'center' && (axis === 'both' || (Math.abs(nextX + ref.dx) < 0.005 && Math.abs(nextY + ref.dy) < 0.005)),
		});
		showHud(true);
	}

	function anchorPlace(ax, ay) {
		if (studio.posLocked) {
			note('Position locked (P)');
			return;
		}
		const ref = getRefOffset();
		const edge = 0.5 - studio.safeMargin;
		const tx = ax === 0 ? -ref.dx : ax < 0 ? -edge + (studio.alignRef === 'bounds' ? ref.hw - ref.dx : 0) : edge - (studio.alignRef === 'bounds' ? ref.hw + ref.dx : 0);
		const ty = ay === 0 ? -ref.dy : ay < 0 ? -edge + (studio.alignRef === 'bounds' ? ref.hh - ref.dy : 0) : edge - (studio.alignRef === 'bounds' ? ref.hh + ref.dy : 0);
		updateScene({ render: { x: round3(clamp(tx, -POS_LIMIT, POS_LIMIT)), y: round3(clamp(ty, -POS_LIMIT, POS_LIMIT)) } }, true);
		flashSnap({ x: ax * edge, y: ay * edge, center: ax === 0 && ay === 0 });
		showHud(true);
	}

	function applyMagneticSnap(nx, ny, altOverride) {
		if (!studio.snap || altOverride) {
			activeSnap = { x: null, y: null, center: false, slice: null };
			return { x: nx, y: ny };
		}
		const ref = getRefOffset();
		const edge = 0.5 - studio.safeMargin;
		const targets = [0, -edge, edge];
		if (studio.guideMode === 'thirds') targets.push(-1 / 6, 1 / 6);
		else if (studio.guideMode === 'golden') targets.push(-0.118, 0.118);

		let sx = nx;
		let sy = ny;
		let hitX = null;
		let hitY = null;

		const cx = nx + ref.dx;
		const cy = ny + ref.dy;
		for (let i = 0; i < targets.length; i++) {
			const t = targets[i];
			const testX = t === 0 ? cx : t < 0 ? cx - ref.hw : cx + ref.hw;
			if (Math.abs(testX - t) < SNAP_THRESHOLD) {
				sx = t === 0 ? -ref.dx : t < 0 ? t + ref.hw - ref.dx : t - ref.hw - ref.dx;
				hitX = t;
				break;
			}
		}
		for (let i = 0; i < targets.length; i++) {
			const t = targets[i];
			const testY = t === 0 ? cy : t < 0 ? cy - ref.hh : cy + ref.hh;
			if (Math.abs(testY - t) < SNAP_THRESHOLD) {
				sy = t === 0 ? -ref.dy : t < 0 ? t + ref.hh - ref.dy : t - ref.hh - ref.dy;
				hitY = t;
				break;
			}
		}
		activeSnap = { x: hitX, y: hitY, center: hitX === 0 && hitY === 0, slice: null };
		return { x: round3(sx), y: round3(sy) };
	}

	function flashSnap(state) {
		activeSnap = Object.assign({ x: null, y: null, center: false, slice: null }, state);
		renderOverlay();
		clearTimeout(snapClearTimer);
		snapClearTimer = setTimeout(() => {
			activeSnap = { x: null, y: null, center: false, slice: null };
			renderOverlay();
		}, 900);
	}

	function showHud(autoFade) {
		const r = fx.getPreset().render;
		const ref = getRefOffset();
		const isCentered = Math.abs(r.x + ref.dx) < 0.008 && Math.abs(r.y + ref.dy) < 0.008;
		coordHud.innerHTML =
			'<span>X ' + r.x.toFixed(2) + ' · Y ' + r.y.toFixed(2) + ' · Z ' + (r.z || 0).toFixed(2) + '</span>' +
			(studio.posLocked ? '<span class="badge">LOCKED</span>' : '') +
			(isCentered ? '<span class="badge">CENTERED</span>' : '');
		coordHud.classList.add('show');
		clearTimeout(hudTimer);
		if (autoFade) hudTimer = setTimeout(() => coordHud.classList.remove('show'), HUD_MS);
	}

	function renderOverlay() {
		const parts = [];
		const line = (x1, y1, x2, y2, stroke, op, dash, sw) =>
			'<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + stroke + '" stroke-opacity="' + op + '" stroke-width="' + (sw || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' vector-effect="non-scaling-stroke"/>';

		const g = studio.guideMode;
		const m = studio.safeMargin * 1000;
		if (g === 'center') {
			parts.push(line(500, 0, 500, 1000, '#ffffff', 0.22));
			parts.push(line(0, 500, 1000, 500, '#ffffff', 0.22));
			parts.push('<circle cx="500" cy="500" r="10" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="1" vector-effect="non-scaling-stroke"/>');
		} else if (g === 'thirds') {
			parts.push(line(333.3, 0, 333.3, 1000, '#ffffff', 0.18));
			parts.push(line(666.7, 0, 666.7, 1000, '#ffffff', 0.18));
			parts.push(line(0, 333.3, 1000, 333.3, '#ffffff', 0.18));
			parts.push(line(0, 666.7, 1000, 666.7, '#ffffff', 0.18));
			parts.push(line(500, 482, 500, 518, '#ffffff', 0.32));
			parts.push(line(482, 500, 518, 500, '#ffffff', 0.32));
		} else if (g === 'golden') {
			parts.push(line(382, 0, 382, 1000, '#ffffff', 0.2, '4 4'));
			parts.push(line(618, 0, 618, 1000, '#ffffff', 0.2, '4 4'));
			parts.push(line(0, 382, 1000, 382, '#ffffff', 0.2, '4 4'));
			parts.push(line(0, 618, 1000, 618, '#ffffff', 0.2, '4 4'));
		} else if (g === 'margins') {
			const inset = Math.max(50, m);
			parts.push('<rect x="' + inset + '" y="' + inset + '" width="' + (1000 - inset * 2) + '" height="' + (1000 - inset * 2) + '" fill="none" stroke="#ffffff" stroke-opacity="0.28" stroke-dasharray="5 4" stroke-width="1" vector-effect="non-scaling-stroke"/>');
			parts.push(line(500, 480, 500, 520, '#ffffff', 0.35));
			parts.push(line(480, 500, 520, 500, '#ffffff', 0.35));
		} else if (g === 'grid') {
			for (let k = 100; k < 1000; k += 100) {
				parts.push(line(k, 0, k, 1000, '#ffffff', k === 500 ? 0.22 : 0.09));
				parts.push(line(0, k, 1000, k, '#ffffff', k === 500 ? 0.22 : 0.09));
			}
		}

		if (studio.safeMargin > 0 && g !== 'margins') {
			parts.push('<rect x="' + m + '" y="' + m + '" width="' + (1000 - m * 2) + '" height="' + (1000 - m * 2) + '" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-dasharray="3 5" stroke-width="1" vector-effect="non-scaling-stroke"/>');
		}

		if (studio.showBounds) {
			const b = fx.bounds();
			if (!b.empty) {
				const x = (b.minX + 0.5) * 1000;
				const y = (b.minY + 0.5) * 1000;
				const w = b.w * 1000;
				const h = b.h * 1000;
				const cx = (b.cx + 0.5) * 1000;
				const cy = (b.cy + 0.5) * 1000;
				parts.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="none" stroke="#ffffff" stroke-opacity="0.34" stroke-dasharray="4 3" stroke-width="1" vector-effect="non-scaling-stroke"/>');
				parts.push(line(cx - 10, cy, cx + 10, cy, '#ffffff', 0.6));
				parts.push(line(cx, cy - 10, cx, cy + 10, '#ffffff', 0.6));
			}
		}

		if (activeSnap.x !== null) {
			const px = (activeSnap.x + 0.5) * 1000;
			parts.push(line(px, 0, px, 1000, '#ffffff', 0.82, activeSnap.x === 0 ? '' : '4 3', 1.2));
		}
		if (activeSnap.y !== null) {
			const py = (activeSnap.y + 0.5) * 1000;
			parts.push(line(0, py, 1000, py, '#ffffff', 0.82, activeSnap.y === 0 ? '' : '4 3', 1.2));
		}
		if (activeSnap.center) {
			parts.push('<polygon points="500,486 514,500 500,514 486,500" fill="none" stroke="#ffffff" stroke-opacity="0.95" stroke-width="1.4" vector-effect="non-scaling-stroke"/>');
		}

		if (studio.tool === 'light') {
			const ls = fx.lightState();
			parts.push('<circle cx="500" cy="500" r="380" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-dasharray="4 6" stroke-width="1" vector-effect="non-scaling-stroke"/>');
			parts.push(line(500, 120, 500, 880, '#ffffff', 0.1));
			parts.push(line(120, 500, 880, 500, '#ffffff', 0.1));
			ls.handles.forEach((h) => {
				const isSpatial = h.type === 'point' || h.type === 'spot';
				const gx = clamp(500 + (isSpatial ? h.x * 260 : (h.az / Math.PI) * 380), 40, 960);
				const gy = clamp(500 - (isSpatial ? h.y * 260 : h.el * 380), 40, 960);
				const sel = h.idx === studio.selectedLight;
				const neg = h.intensity < 0;
				const back = !isSpatial && h.lz < 0;
				const op = h.active ? (sel ? 0.95 : 0.55) : 0.2;
				parts.push(line(500, 500, gx, gy, '#ffffff', sel ? 0.42 : 0.16, back ? '3 4' : '4 4'));
				if (h.type === 'scan') {
					const sx = -h.ly * 420;
					const sy = h.lx * 420;
					parts.push(line(gx - sx, gy - sy, gx + sx, gy + sy, '#ffffff', op * 0.7, '6 3', 1.2));
				} else if (h.type === 'spot') {
					const ang = Math.atan2(500 - gy, 500 - gx);
					const cLen = 90;
					const a1 = ang - h.cone * 0.5;
					const a2 = ang + h.cone * 0.5;
					parts.push(line(gx, gy, gx + Math.cos(a1) * cLen, gy + Math.sin(a1) * cLen, '#ffffff', op * 0.5));
					parts.push(line(gx, gy, gx + Math.cos(a2) * cLen, gy + Math.sin(a2) * cLen, '#ffffff', op * 0.5));
				}
				const r = sel ? 20 : 13;
				parts.push(
					'<circle cx="' + gx + '" cy="' + gy + '" r="' + r + '" fill="' + (neg ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.12)') + '" stroke="#ffffff" stroke-opacity="' + op + '" stroke-width="' + (sel ? 1.8 : 1.1) + '"' + (back || neg ? ' stroke-dasharray="4 3"' : '') + ' vector-effect="non-scaling-stroke"/>'
				);
				if (neg) {
					parts.push(line(gx - 7, gy, gx + 7, gy, '#ffffff', op));
				} else {
					parts.push('<circle cx="' + gx + '" cy="' + gy + '" r="' + (sel ? 4 : 2.5) + '" fill="#ffffff" fill-opacity="' + op + '"/>');
				}
				parts.push('<text x="' + (gx + r + 5) + '" y="' + (gy + 4) + '" fill="#ffffff" fill-opacity="' + op + '" font-size="18" font-family="ui-monospace,monospace">' + (h.idx + 1) + '</text>');
			});
		}

		if (activeSnap.slice) {
			const sl = activeSnap.slice;
			parts.push(line(sl.x1, sl.y1, sl.x2, sl.y2, '#ffffff', 0.85, '6 4', 1.3));
		}

		snapSvg.innerHTML = parts.join('');
	}

	function renderDrawPreview() {
		drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
		if (studio.tool !== 'draw' || !strokes.length) return;
		const w = drawCanvas.width;
		const h = drawCanvas.height;
		const cx = w * 0.5;
		const cy = h * 0.5;
		const scale = Math.min(w, h) * 0.42;
		drawCtx.strokeStyle = 'rgba(255,255,255,0.45)';
		drawCtx.lineWidth = 1.5;
		const sym = studio.drawSym;
		const drawPath = (pts, transform) => {
			if (pts.length < 2) return;
			drawCtx.beginPath();
			pts.forEach((pt, idx) => {
				const t = transform(pt.x, pt.y);
				const sx = cx + t[0] * scale;
				const sy = cy - t[1] * scale;
				if (idx === 0) drawCtx.moveTo(sx, sy);
				else drawCtx.lineTo(sx, sy);
			});
			drawCtx.stroke();
		};
		strokes.forEach((st) => {
			if (sym === 2) {
				drawPath(st, (x, y) => [x, y]);
				drawPath(st, (x, y) => [-x, y]);
			} else if (sym > 2) {
				for (let k = 0; k < sym; k++) {
					const ang = (k * Math.PI * 2) / sym;
					const c = Math.cos(ang);
					const s = Math.sin(ang);
					drawPath(st, (x, y) => [x * c - y * s, x * s + y * c]);
				}
			} else {
				drawPath(st, (x, y) => [x, y]);
			}
		});
	}

	function bakeStrokes() {
		if (!strokes.length) {
			if (isCloudShape(fx.getPreset().shape)) updateScene({ cloud: '' }, true);
			return;
		}
		const built = IMPORTERS.fromStrokes(strokes, {
			count: studio.cloudBudget,
			symmetry: studio.drawSym,
			lathe: studio.drawLathe,
			thickness: studio.drawThick,
		});
		if (!built) return;
		updateScene(built, true);
		note('Sculpt encoded · ' + sizeOf(built.cloud));
	}

	frame.addEventListener('pointerdown', (e) => {
		if (e.button !== 0 && e.button !== 2) return;
		const rect = frame.getBoundingClientRect();
		if (studio.tool === 'draw' && e.button === 0) {
			const scale = Math.min(rect.width, rect.height) * 0.42;
			activeStroke = [{ x: (e.clientX - rect.left - rect.width * 0.5) / scale, y: -(e.clientY - rect.top - rect.height * 0.5) / scale }];
			strokes.push(activeStroke);
			frame.setPointerCapture(e.pointerId);
			renderDrawPreview();
			return;
		}
		if (studio.tool === 'light' && e.button === 0) {
			const ls = fx.lightState();
			const sx = ((e.clientX - rect.left) / rect.width) * 1000;
			const sy = ((e.clientY - rect.top) / rect.height) * 1000;
			let best = -1;
			let bestD = 55;
			ls.handles.forEach((h) => {
				const isSp = h.type === 'point' || h.type === 'spot';
				const gx = clamp(500 + (isSp ? h.x * 260 : (h.az / Math.PI) * 380), 40, 960);
				const gy = clamp(500 - (isSp ? h.y * 260 : h.el * 380), 40, 960);
				const d = Math.hypot(sx - gx, sy - gy);
				if (d < bestD) {
					bestD = d;
					best = h.idx;
				}
			});
			if (best >= 0) {
				studio.selectedLight = best;
				syncUI();
			}
			const p0 = fx.getPreset();
			const em0 = p0.light.rig[studio.selectedLight] || p0.light.rig[0];
			grab = {
				mode: 'light',
				x: e.clientX,
				y: e.clientY,
				sub: e.altKey ? 'rig' : e.shiftKey ? 'power' : 'pos',
				yaw0: p0.light.yaw,
				pitch0: p0.light.pitch,
				int0: em0 ? em0.intensity : 1,
				wrap0: em0 ? em0.wrap : 0.35,
			};
			frame.setPointerCapture(e.pointerId);
			if (grab.sub === 'pos') updateLightFromPointer(e);
			return;
		}
		if (studio.tool === 'slice' && e.button === 0) {
			grab = { mode: 'slice', x: e.clientX, y: e.clientY };
			frame.setPointerCapture(e.pointerId);
			updateSliceFromPointer(e);
			return;
		}
		const swap = e.button === 2 || e.shiftKey;
		const baseTool = studio.tool === 'orbit' ? 'orbit' : 'move';
		const mode = studio.posLocked ? 'orbit' : swap ? (baseTool === 'move' ? 'orbit' : 'move') : baseTool;
		const p = fx.getPreset();
		grab = { x: e.clientX, y: e.clientY, mode, rawX: p.render.x, rawY: p.render.y };
		frame.classList.add('dragging');
		frame.setPointerCapture(e.pointerId);
	});

	function updateLightFromPointer(e) {
		const p = fx.getPreset();
		const rig = p.light.rig.map((em) => Object.assign({}, em));
		const idx = clamp(studio.selectedLight, 0, Math.max(0, rig.length - 1));
		if (!rig[idx]) return;
		if (grab && grab.sub === 'rig') {
			const dx = e.clientX - grab.x;
			const dy = e.clientY - grab.y;
			updateScene({
				light: {
					on: true,
					yaw: round2(clamp(grab.yaw0 + dx * 0.01, -Math.PI, Math.PI)),
					pitch: round2(clamp(grab.pitch0 - dy * 0.006, -1.4, 1.4)),
				},
			}, false);
			return;
		}
		if (grab && grab.sub === 'power') {
			const dx = e.clientX - grab.x;
			const dy = grab.y - e.clientY;
			rig[idx].intensity = round2(clamp(grab.int0 + dy * 0.012, -3, 4));
			rig[idx].wrap = round2(clamp(grab.wrap0 + dx * 0.004, 0, 1));
			updateScene({ light: { on: true, rig } }, false);
			return;
		}
		const rect = frame.getBoundingClientRect();
		const em = rig[idx];
		if (em.type === 'point' || em.type === 'spot') {
			em.x = round2(clamp(((e.clientX - rect.left) / rect.width - 0.5) / 0.26, -2.5, 2.5));
			em.y = round2(clamp((0.5 - (e.clientY - rect.top) / rect.height) / 0.26, -2.5, 2.5));
		} else {
			const nx = clamp(((e.clientX - rect.left) / rect.width - 0.5) / 0.38, -1, 1);
			const ny = clamp((0.5 - (e.clientY - rect.top) / rect.height) / 0.38, -1, 1);
			em.az = round2(nx * Math.PI);
			em.el = round2(ny);
		}
		updateScene({ light: { on: true, rig } }, false);
	}

	function updateSliceFromPointer(e) {
		const rect = frame.getBoundingClientRect();
		const nx = (e.clientX - rect.left) / rect.width - 0.5;
		const ny = (e.clientY - rect.top) / rect.height - 0.5;
		const dist = Math.hypot(nx, ny);
		const ang = Math.atan2(-ny, nx);
		const cut = round2(clamp(0.5 - dist * 1.4, 0, 0.95));
		const cx = (nx + 0.5) * 1000;
		const cy = (ny + 0.5) * 1000;
		const tx = -Math.sin(ang) * 900;
		const ty = -Math.cos(ang) * 900;
		activeSnap.slice = { x1: cx - tx, y1: cy - ty, x2: cx + tx, y2: cy + ty };
		updateScene({ mods: { cut, cutAngle: round2(ang) } }, false);
	}

	frame.addEventListener('pointermove', (e) => {
		if (activeStroke) {
			const rect = frame.getBoundingClientRect();
			const scale = Math.min(rect.width, rect.height) * 0.42;
			activeStroke.push({ x: (e.clientX - rect.left - rect.width * 0.5) / scale, y: -(e.clientY - rect.top - rect.height * 0.5) / scale });
			renderDrawPreview();
			return;
		}
		if (!grab) return;
		if (grab.mode === 'light') {
			updateLightFromPointer(e);
			return;
		}
		if (grab.mode === 'slice') {
			updateSliceFromPointer(e);
			return;
		}
		const dx = e.clientX - grab.x;
		const dy = e.clientY - grab.y;
		grab.x = e.clientX;
		grab.y = e.clientY;
		const p = fx.getPreset();
		if (grab.mode === 'move') {
			const w = Math.max(1, frame.clientWidth);
			const h = Math.max(1, frame.clientHeight);
			grab.rawX = clamp(grab.rawX + dx / w, -POS_LIMIT, POS_LIMIT);
			grab.rawY = clamp(grab.rawY + dy / h, -POS_LIMIT, POS_LIMIT);
			const snapped = applyMagneticSnap(grab.rawX, grab.rawY, e.altKey);
			updateScene({ render: { x: snapped.x, y: snapped.y } }, false);
			showHud(false);
		} else {
			let yaw = p.motion.yaw + dx * ORBIT_SENS;
			if (yaw > Math.PI) yaw -= Math.PI * 2;
			else if (yaw < -Math.PI) yaw += Math.PI * 2;
			updateScene({
				motion: {
					yaw: round2(yaw),
					tilt: round2(clamp(p.motion.tilt + dy * ORBIT_SENS, -TILT_LIMIT, TILT_LIMIT)),
				},
			}, false);
		}
	});

	function endGrab() {
		if (activeStroke) {
			activeStroke = null;
			bakeStrokes();
			return;
		}
		if (!grab) return;
		grab = null;
		frame.classList.remove('dragging');
		activeSnap = { x: null, y: null, center: false, slice: null };
		renderOverlay();
		showHud(true);
		recordHistory(true);
	}

	frame.addEventListener('pointerup', endGrab);
	frame.addEventListener('pointercancel', endGrab);
	frame.addEventListener('contextmenu', (e) => e.preventDefault());
	frame.addEventListener('dblclick', () => {
		if (studio.tool !== 'draw') resetFraming();
	});
	frame.addEventListener(
		'wheel',
		(e) => {
			if (!studio.wheelZoom) return;
			e.preventDefault();
			const next = clamp(fx.getPreset().render.zoom * Math.exp(-e.deltaY * WHEEL_SENS), ZOOM_MIN, ZOOM_MAX);
			updateScene({ render: { zoom: round2(next) } }, false);
		},
		{ passive: false }
	);

	stage.addEventListener('dragenter', (e) => {
		e.preventDefault();
		dragDepth++;
		stage.classList.add('stage-drop');
	});
	stage.addEventListener('dragover', (e) => {
		e.preventDefault();
	});
	stage.addEventListener('dragleave', () => {
		dragDepth = Math.max(0, dragDepth - 1);
		if (!dragDepth) stage.classList.remove('stage-drop');
	});
	stage.addEventListener('drop', async (e) => {
		e.preventDefault();
		dragDepth = 0;
		stage.classList.remove('stage-drop');
		const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
		if (!file) return;
		await ingestFile(file);
	});

	async function ingestFile(file) {
		const name = (file.name || '').toLowerCase();
		if (name.endsWith('.json')) {
			try {
				applyPreset(JSON.parse(await file.text()));
				note('Loaded preset: ' + file.name);
			} catch (e) {
				note('Invalid JSON preset');
			}
		} else if (name.endsWith('.svg')) {
			const markup = await file.text();
			studio.svgOpts.markup = markup;
			const built = await IMPORTERS.fromSvg(markup, { count: studio.cloudBudget, mode: studio.svgOpts.mode, depth: studio.svgOpts.depth });
			if (built) {
				updateScene(FX.merge(prepareStage('flat', true), built), true);
				note('Imported SVG · ' + sizeOf(built.cloud));
			} else note('Could not parse SVG');
		} else if (name.endsWith('.obj') || name.endsWith('.stl')) {
			const built = await IMPORTERS.fromMeshFile(file, { count: studio.cloudBudget });
			if (built) {
				updateScene(FX.merge(prepareStage('3d'), built), true);
				note('Imported 3D ' + built.shape + ' · ' + sizeOf(built.cloud));
			} else note('Empty 3D mesh');
		} else if (/\.(png|jpe?g|webp|gif)$/i.test(name)) {
			studio.imgOpts.file = file;
			await resampleImage(true);
		} else {
			note('Unsupported file: ' + file.name);
		}
	}

	async function resampleImage(fresh) {
		if (!studio.imgOpts.file) return;
		const built = await IMPORTERS.fromImage(studio.imgOpts.file, {
			count: studio.cloudBudget,
			mode: studio.imgOpts.mode,
			depth: studio.imgOpts.depth,
			threshold: studio.imgOpts.threshold,
			invert: studio.imgOpts.invert,
		});
		if (built) {
			updateScene(FX.merge(prepareStage('flat', !!fresh), built), true);
			note('Image encoded · ' + sizeOf(built.cloud));
		} else note('No bright pixels above threshold');
	}

	const ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown']);
	const heldKeys = new Set();
	const keyTimes = new Map();
	let keyMods = { shift: false, fine: false, alt: false };
	let holdRaf = 0;
	let lastHoldTime = 0;
	let detent = { x: 0, y: 0, z: 0 };

	function isTextFocused(target) {
		return target && target.matches && target.matches('input, textarea, select, [contenteditable]');
	}

	function nudgeAxis(dx, dy, dz, isTap) {
		if (studio.posLocked) {
			if (isTap) note('Position locked (P)');
			return;
		}
		const p = fx.getPreset();
		const ref = getRefOffset();
		let nx = p.render.x + dx;
		let ny = p.render.y + dy;
		let nz = (p.render.z || 0) + dz;

		if (isTap && studio.snap && !keyMods.alt) {
			if (dx !== 0 && Math.sign(p.render.x + ref.dx) !== Math.sign(nx + ref.dx) && Math.abs(nx + ref.dx) < 0.06) nx = -ref.dx;
			if (dy !== 0 && Math.sign(p.render.y + ref.dy) !== Math.sign(ny + ref.dy) && Math.abs(ny + ref.dy) < 0.06) ny = -ref.dy;
			if (dz !== 0 && Math.sign(p.render.z || 0) !== Math.sign(nz) && Math.abs(nz) < 0.22) nz = 0;
		}

		nx = round3(clamp(nx, -POS_LIMIT, POS_LIMIT));
		ny = round3(clamp(ny, -POS_LIMIT, POS_LIMIT));
		nz = round3(clamp(nz, -Z_LIMIT, Z_LIMIT));
		updateScene({ render: { x: nx, y: ny, z: nz } }, isTap);

		const snapHitX = Math.abs(nx + ref.dx) < 0.004 ? 0 : null;
		const snapHitY = Math.abs(ny + ref.dy) < 0.004 ? 0 : null;
		if (snapHitX !== null || snapHitY !== null) {
			flashSnap({ x: snapHitX, y: snapHitY, center: snapHitX === 0 && snapHitY === 0 });
		}
		showHud(isTap);
	}

	function keyAxes(key, alt) {
		let ax = 0, ay = 0, az = 0;
		if (key === 'ArrowLeft') ax = -1;
		else if (key === 'ArrowRight') ax = 1;
		else if (key === 'PageUp') {
			if (studio.arrowMode === 'depth') ay = -1;
			else az = 1;
		} else if (key === 'PageDown') {
			if (studio.arrowMode === 'depth') ay = 1;
			else az = -1;
		} else if (key === 'ArrowUp' || key === 'ArrowDown') {
			const dir = key === 'ArrowUp' ? -1 : 1;
			const useDepth = (studio.arrowMode === 'depth') !== !!alt;
			if (useDepth) az = -dir;
			else ay = dir;
		}
		return [ax, ay, az];
	}

	function holdTick(now) {
		if (!heldKeys.size) {
			holdRaf = 0;
			return;
		}
		const dt = lastHoldTime ? Math.min(0.05, (now - lastHoldTime) / 1000) : 1 / 60;
		lastHoldTime = now;

		let vx = 0, vy = 0, vz = 0;
		heldKeys.forEach((key) => {
			if (now - (keyTimes.get(key) || now) < HOLD_DELAY_MS) return;
			const [ax, ay, az] = keyAxes(key, keyMods.alt);
			vx += ax;
			vy += ay;
			vz += az;
		});

		if (vx || vy || vz) {
			const mult = keyMods.shift ? 2.6 : keyMods.fine ? 0.25 : 1;
			const xySpeed = 0.45 * mult;
			const zSpeed = 1.35 * mult;
			const p = fx.getPreset();
			const ref = getRefOffset();
			let dx = vx * xySpeed * dt;
			let dy = vy * xySpeed * dt;
			let dz = vz * zSpeed * dt;

			if (studio.snap && !keyMods.alt) {
				if (dx !== 0 && now < detent.x) dx = 0;
				else if (dx !== 0 && Math.sign(p.render.x + ref.dx) !== Math.sign(p.render.x + ref.dx + dx)) {
					dx = -(p.render.x + ref.dx);
					detent.x = now + DETENT_MS;
				}
				if (dy !== 0 && now < detent.y) dy = 0;
				else if (dy !== 0 && Math.sign(p.render.y + ref.dy) !== Math.sign(p.render.y + ref.dy + dy)) {
					dy = -(p.render.y + ref.dy);
					detent.y = now + DETENT_MS;
				}
				if (dz !== 0 && now < detent.z) dz = 0;
				else if (dz !== 0 && Math.sign(p.render.z || 0) !== Math.sign((p.render.z || 0) + dz)) {
					dz = -(p.render.z || 0);
					detent.z = now + DETENT_MS;
				}
			}
			if (dx || dy || dz) nudgeAxis(dx, dy, dz, false);
		}
		holdRaf = requestAnimationFrame(holdTick);
	}

	document.addEventListener('keydown', (e) => {
		keyMods = { shift: e.shiftKey, fine: e.ctrlKey || e.metaKey, alt: e.altKey };
		if (isTextFocused(e.target)) return;
		const lower = e.key.toLowerCase();

		if ((e.metaKey || e.ctrlKey) && lower === 'z') {
			e.preventDefault();
			if (e.shiftKey) redo();
			else undo();
			return;
		}
		if ((e.metaKey || e.ctrlKey) && lower === 'y') {
			e.preventDefault();
			redo();
			return;
		}

		if (ARROW_KEYS.has(e.key)) {
			e.preventDefault();
			keyMods = { shift: e.shiftKey, fine: e.ctrlKey || e.metaKey, alt: e.altKey };
			if (!heldKeys.has(e.key)) {
				heldKeys.add(e.key);
				keyTimes.set(e.key, performance.now());
				const [ax, ay, az] = keyAxes(e.key, e.altKey);
				const xyStep = e.shiftKey ? 0.05 : e.ctrlKey || e.metaKey ? 0.002 : 0.01;
				const zStep = e.shiftKey ? 0.2 : e.ctrlKey || e.metaKey ? 0.01 : 0.05;
				nudgeAxis(ax * xyStep, ay * xyStep, az * zStep, true);
				if (!holdRaf) {
					lastHoldTime = performance.now();
					holdRaf = requestAnimationFrame(holdTick);
				}
			}
			return;
		}

		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.key === '?') {
			e.preventDefault();
			toggleModal(true);
			return;
		}
		if (e.key === 'Escape') {
			toggleModal(false);
			return;
		}
		const HOTKEYS = {
			r: randomize,
			' ': togglePause,
			f: toggleFullscreen,
			h: toggleUi,
			m: () => setTool('move'),
			o: () => setTool('orbit'),
			b: () => setTool('draw'),
			k: () => setTool('slice'),
			l: () => setTool('light'),
			g: cycleGuides,
			s: toggleSnap,
			'0': () => alignAction('both', 'center'),
			c: () => alignAction('both', 'center'),
			w: () => nudgeAxis(0, 0, 0.05, true),
			q: () => nudgeAxis(0, 0, -0.05, true),
			p: togglePosLock,
		};
		const action = HOTKEYS[lower];
		if (!action) return;
		e.preventDefault();
		action();
	});

	document.addEventListener('keyup', (e) => {
		keyMods = { shift: e.shiftKey, fine: e.ctrlKey || e.metaKey, alt: e.altKey };
		if (heldKeys.has(e.key)) {
			heldKeys.delete(e.key);
			keyTimes.delete(e.key);
			if (!heldKeys.size) {
				showHud(true);
				recordHistory(true);
			}
		}
	});

	window.addEventListener('blur', () => {
		heldKeys.clear();
		keyTimes.clear();
	});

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
		if (preset.shape !== 'sdf') delete preset.sdf;
		if (!isCloudShape(preset.shape)) delete preset.cloud;
		if (!preset.light.on) delete preset.light;
		else {
			if (!preset.light.expr) delete preset.light.expr;
			if (!preset.light.lfos.length) delete preset.light.lfos;
			if (preset.light.gobo.type === 'off') delete preset.light.gobo;
		}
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
				const match = DECLARATION.exec(unit);
				if (match && new RegExp('\\b' + match[1] + '\\b').test(text)) {
					kept.add(unit);
					text += unit;
					grew = true;
				}
			});
		}
		const shape = block[0].replace(/\n\t\t\tgroup: '[^']*',/, '');
		return 'const SHAPES = (function () {\n' + units.filter((unit) => kept.has(unit)).join('\n') + '\nreturn {' + shape + '\n};\n})();';
	}

	function runtimeCode(component, shape, preset) {
		let src = String(createParticleFX);
		const needsRpn = !!(preset && preset.light && preset.light.on && preset.light.expr);
		if (!needsRpn) src = src.replace(/\/\*LIGHT_RPN_START\*\/[\s\S]*?\/\*LIGHT_RPN_END\*\//, '');
		src = src.replace(COMMENT_LINES, '');
		if (!component) src = src.replace(/\n\tfunction defineElement\(tag\) \{[\s\S]*?\n\t\}\n/, '\n');
		if (shape !== 'formula') src = src.replace(/\n\t\tformula: [^\n]*/, '');
		if (shape !== 'sdf') src = src.replace(/\n\t\tsdf: [^\n]*/, '');
		if (!isCloudShape(shape)) src = src.replace(/\n\t\tcloud: [^\n]*/, '');
		return src.replace(/\n\treturn \{ mount[^\n]*\};/, '\n\treturn { mount' + (component ? ', defineElement' : '') + ' };');
	}

	function bundle(component, preset) {
		const shape = fx.getPreset().shape;
		return compact(shapesCode(shape) + '\nconst ParticleFX = (' + runtimeCode(component, shape, preset) + ')(SHAPES);');
	}

	function escapeJsonForScript(obj) {
		return JSON.stringify(obj)
			.replace(/</g, '\\u003c')
			.replace(/>/g, '\\u003e')
			.replace(/&/g, '\\u0026')
			.replace(/\u2028/g, '\\u2028')
			.replace(/\u2029/g, '\\u2029');
	}

	function snippet(component) {
		const exp = exportPreset();
		const code = bundle(component, exp);
		if (studio.exportMode === 'external') {
			if (!component) {
				return (
					'<script>\n' + code +
					'\nfetch("./' + EXTERNAL_PRESET_FILE + '").then((r) => r.json()).then((p) => ParticleFX.mount(null, p));\n</script>'
				);
			}
			return (
				'<script>\n' + code + '\nParticleFX.defineElement();\n</script>\n' +
				'<particle-fx src="./' + EXTERNAL_PRESET_FILE + '" style="display:block;width:100%;height:100vh"></particle-fx>'
			);
		}
		const json = escapeJsonForScript(exp);
		if (!component) return '<script>\n' + code + '\nconst fx = ParticleFX.mount(null, ' + json + ');\n</script>';
		if (json.length <= ATTR_PRESET_MAX) {
			const attr = json.replace(/'/g, '&#39;');
			return (
				'<script>\n' + code + '\nParticleFX.defineElement();\n</script>\n' +
				"<particle-fx preset='" + attr + "' style=\"display:block;width:100%;height:100vh\"></particle-fx>"
			);
		}
		return (
			'<script>\n' + code + '\nParticleFX.defineElement();\n</script>\n' +
			'<particle-fx style="display:block;width:100%;height:100vh">\n<script type="application/json">\n' + json + '\n</script>\n</particle-fx>'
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

	function exportPng(scale) {
		const url = fx.snapshot(scale);
		const link = el('a', { href: url, download: 'particle-studio-' + scale + 'x.png' });
		link.click();
		note('Exported PNG ' + scale + '×');
	}

	function exportSvg() {
		const svg = fx.toSvg();
		downloadText('particle-studio.svg', svg, 'image/svg+xml');
	}

	function recordWebm() {
		if (recording) return;
		if (!fx.canvas.captureStream || typeof MediaRecorder === 'undefined') {
			note('Video capture unsupported in this browser');
			return;
		}
		const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
		const mime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
		if (!mime) {
			note('No supported video codec in this browser');
			return;
		}
		recording = true;
		const wasPaused = paused;
		if (wasPaused) fx.play();
		const chunks = [];
		const stream = fx.canvas.captureStream(60);
		const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
		rec.ondataavailable = (e) => {
			if (e.data && e.data.size) chunks.push(e.data);
		};
		rec.onstop = () => {
			recording = false;
			if (wasPaused) fx.pause();
			const ext = mime.includes('mp4') ? 'mp4' : 'webm';
			downloadBlob('particle-loop.' + ext, new Blob(chunks, { type: mime.split(';')[0] }));
		};
		rec.start();
		note('Recording ' + studio.loopSec + 's loop...');
		setTimeout(() => {
			if (rec.state !== 'inactive') rec.stop();
		}, studio.loopSec * 1000);
	}

	function importJson() {
		const text = prompt('Paste preset JSON');
		if (!text) return;
		try {
			applyPreset(JSON.parse(text));
			note('Imported preset');
		} catch (e) {
			note('Invalid JSON');
		}
	}

	function readProjects() {
		try {
			return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
		} catch (e) {
			return [];
		}
	}

	function writeProjects(list) {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
		} catch (e) {}
	}

	function randomize() {
		const shapeList = Object.keys(FX.shapes).filter((k) => !isCustomShape(k));
		const palette = Math.random() < 0.45 ? randomMonochrome() : pick(Object.values(PALETTES));
		updateScene({
			shape: pick(shapeList),
			seed: Math.floor(Math.random() * SEED_MAX),
			params: { a: round2(Math.random()), b: round2(Math.random()), c: round2(Math.random()) },
			mods: {
				twist: Math.random() < 0.35 ? round2(rand(-1.8, 1.8)) : 0,
				noise: Math.random() < 0.35 ? round2(rand(0, 0.06)) : 0,
				curl: Math.random() < 0.3 ? round2(rand(0, 0.5)) : 0,
			},
			color: { mode: pick(COLOR_MODES), stops: palette.stops },
			render: { bg: palette.bg },
		}, true);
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

	function setTool(tool) {
		studio.tool = tool;
		frame.classList.toggle('tool-draw', tool === 'draw');
		frame.classList.toggle('tool-slice', tool === 'slice');
		frame.classList.toggle('tool-light', tool === 'light');
		if (tool === 'draw') {
			if (studio.sourceTab !== 'Draw') setSourceTab('Draw');
			updateScene(prepareStage('draw'), true);
		}
		renderDrawPreview();
		renderOverlay();
		syncStudioUI();
	}

	function cycleGuides() {
		const idx = GUIDE_MODES.indexOf(studio.guideMode);
		studio.guideMode = GUIDE_MODES[(idx + 1) % GUIDE_MODES.length];
		renderOverlay();
		syncStudioUI();
		note('Guides: ' + studio.guideMode);
	}

	function toggleSnap() {
		studio.snap = !studio.snap;
		syncStudioUI();
		note('Snap: ' + (studio.snap ? 'On' : 'Off'));
	}

	function togglePosLock() {
		studio.posLocked = !studio.posLocked;
		syncStudioUI();
		showHud(true);
		note(studio.posLocked ? 'Position locked · drag orbits 3D' : 'Position unlocked');
	}

	function toggleBounds() {
		studio.showBounds = !studio.showBounds;
		renderOverlay();
		syncStudioUI();
	}

	function setTab(name) {
		studio.activeTab = name;
		TABS.forEach((t) => {
			if (tabPanes[t]) tabPanes[t].classList.toggle('active', t === name);
			if (tabBtns[t]) tabBtns[t].classList.toggle('active', t === name);
		});
		if (name === 'Light') renderMatcapSphere();
	}

	function setLightSubTab(name) {
		studio.lightSubTab = name;
		LIGHT_SUBTABS.forEach((t) => {
			if (lightSubPanes[t]) lightSubPanes[t].style.display = t === name ? 'block' : 'none';
			if (lightSubBtns[t]) lightSubBtns[t].classList.toggle('active', t === name);
		});
	}

	function renderMatcapSphere() {
		if (!matcapCtx) return;
		const size = 68;
		if (!matcapImg) matcapImg = matcapCtx.createImageData(size, size);
		const data = matcapImg.data;
		const ls = fx.lightState();
		const on = fx.getPreset().light.on;
		const oct = ls.oct;
		const os = ls.octSize;
		const half = size * 0.5;
		const rad = half - 2;
		for (let y = 0; y < size; y++) {
			const ny = (half - y - 0.5) / rad;
			for (let x = 0; x < size; x++) {
				const nx = (x + 0.5 - half) / rad;
				const r2 = nx * nx + ny * ny;
				const idx = (y * size + x) * 4;
				if (r2 > 1) {
					data[idx] = data[idx + 1] = data[idx + 2] = 6;
					data[idx + 3] = 255;
					continue;
				}
				const nz = Math.sqrt(1 - r2);
				let v = Math.round(nz * 145 + 30);
				if (on) {
					const inv = 1 / (Math.abs(nx) + Math.abs(ny) + nz + 1e-6);
					const iu = clamp(((nx * inv * 0.5 + 0.5) * os) | 0, 0, os - 1);
					const iv = clamp(((ny * inv * 0.5 + 0.5) * os) | 0, 0, os - 1);
					v = oct[iv * os + iu];
				}
				data[idx] = data[idx + 1] = data[idx + 2] = v;
				data[idx + 3] = 255;
			}
		}
		matcapCtx.putImageData(matcapImg, 0, 0);
	}

	function setSourceTab(name) {
		studio.sourceTab = name;
		SOURCES.forEach((s) => {
			if (sourcePanes[s]) sourcePanes[s].style.display = s === name ? 'block' : 'none';
			if (sourceBtns[s]) sourceBtns[s].classList.toggle('active', s === name);
		});
		if (name === 'Draw' && studio.tool !== 'draw') {
			setTool('draw');
			return;
		}
		if (name !== 'Draw' && studio.tool === 'draw') setTool('move');
		const cur = fx.getPreset().shape;
		if (name === 'Formula' && cur !== 'formula') updateScene(FX.merge(prepareStage('3d'), { shape: 'formula' }), true);
		else if (name === 'SDF' && cur !== 'sdf') updateScene(FX.merge(prepareStage('3d'), { shape: 'sdf' }), true);
		else if (name === 'Library' && isCustomShape(cur)) updateScene({ shape: lastLibShape }, true);
	}

	const modalBackdrop = el('div', {
		className: 'modal-backdrop',
		onclick(e) {
			if (e.target === modalBackdrop) toggleModal(false);
		},
	});
	const SHORTCUTS = [
		['Move tool', 'M'],
		['Orbit tool', 'O'],
		['Draw / Sculpt', 'B'],
		['Slice / Cut', 'K'],
		['Light Gizmo', 'L'],
		['Cycle Guides', 'G'],
		['Toggle Snap', 'S'],
		['Lock Position', 'P'],
		['Center Both', '0 / C'],
		['Nudge X/Y/Z', 'Arrows'],
		['Coarse / Fine', 'Shift / Cmd'],
		['Depth Fwd / Back', 'W / Q'],
		['Snap Override', 'Alt + Drag'],
		['Undo / Redo', 'Cmd+Z / Shift'],
		['Randomize', 'R'],
		['Pause / Play', 'Space'],
		['Hide UI / Full', 'H / F'],
	];
	modalBackdrop.append(
		el('div', { className: 'modal-card' }, [
			el('div', { className: 'modal-head' }, [
				el('span', { textContent: 'Keyboard Shortcuts' }),
				btn('Close', () => toggleModal(false)),
			]),
			el(
				'div',
				{ className: 'key-grid' },
				SHORTCUTS.map(([desc, key]) => el('div', { className: 'key-row' }, [el('span', { textContent: desc }), el('kbd', { textContent: key })]))
			),
		])
	);
	document.body.append(modalBackdrop);

	function toggleModal(show) {
		modalBackdrop.classList.toggle('show', !!show);
	}

	const shapeGroups = {};
	Object.keys(FX.shapes).forEach((name) => {
		const group = FX.shapes[name].group;
		if (group === 'Custom') return;
		(shapeGroups[group] = shapeGroups[group] || []).push(name);
	});

	const range = (path, label, min, max, step) => ({ path, label, input: { type: 'range', min, max, step } });
	const select = (path, label, options) => ({ path, label, options });
	const check = (path, label) => ({ path, label, input: { type: 'checkbox' } });
	const tone = (path, label) => ({ path, label, tone: true });
	const number = (path, label) => ({ path, label, input: { type: 'number', step: 1 } });

	function attachScrub(out, input, onValue) {
		out.title = 'Drag to scrub · Double-click to reset';
		out.addEventListener('pointerdown', (e) => {
			if (e.button !== 0 || input.disabled) return;
			e.preventDefault();
			const startX = e.clientX;
			const startVal = Number(input.value);
			const min = Number(input.min);
			const max = Number(input.max);
			const step = Number(input.step) || 0.01;
			const span = max - min || 1;
			out.setPointerCapture(e.pointerId);
			const onMove = (ev) => {
				const delta = ((ev.clientX - startX) / 140) * span;
				const snapped = Math.round((clamp(startVal + delta, min, max) - min) / step) * step + min;
				const v = Number(snapped.toFixed(4));
				input.value = v;
				onValue(v, false);
			};
			const onUp = () => {
				out.removeEventListener('pointermove', onMove);
				out.removeEventListener('pointerup', onUp);
				out.removeEventListener('pointercancel', onUp);
				recordHistory(true);
			};
			out.addEventListener('pointermove', onMove);
			out.addEventListener('pointerup', onUp);
			out.addEventListener('pointercancel', onUp);
		});
	}

	function wireLocalRange(input, out, defVal, fmt, onChange, onCommit) {
		const apply = (val, imm) => {
			input.value = val;
			out.textContent = fmt(val);
			if (onChange) onChange(val, imm);
			if (imm && onCommit) onCommit(val);
		};
		const reset = () => apply(defVal, true);
		input.addEventListener('input', () => apply(Number(input.value), false));
		if (onCommit) input.addEventListener('change', () => onCommit(Number(input.value)));
		input.addEventListener('dblclick', reset);
		out.addEventListener('dblclick', reset);
		attachScrub(out, input, (v) => apply(v, false));
	}

	function addControl(spec) {
		if (spec.tone) {
			const swatch = el('span', { className: 'swatch' });
			const input = el('input', { type: 'range', min: 0, max: 100, step: 1 });
			const out = el('output');
			const applyPct = (pct, imm) => {
				const hex = percentToHex(pct);
				swatch.style.background = hex;
				out.textContent = pct + '%';
				updateScene(nest(spec.path, hex), imm);
			};
			const resetTone = () => applyPct(hexToPercent(get(FX.defaults, spec.path)), true);
			input.addEventListener('input', () => applyPct(Number(input.value), false));
			input.addEventListener('dblclick', resetTone);
			out.addEventListener('dblclick', resetTone);
			attachScrub(out, input, (v) => applyPct(Math.round(v), false));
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
		const commit = (val, imm) => {
			if (isRange) out.textContent = Number(val).toFixed(String(spec.input.step).includes('.') ? Math.min(2, String(spec.input.step).split('.')[1].length) : 0);
			updateScene(nest(spec.path, val), imm);
		};
		input.addEventListener('input', () => {
			const val = isCheck ? input.checked : isNumeric ? Number(input.value) : input.value;
			commit(val, !isRange);
		});
		if (isRange) {
			const resetDefault = () => {
				if (input.disabled) return;
				const def = get(FX.defaults, spec.path);
				input.value = def;
				commit(def, true);
			};
			input.addEventListener('dblclick', resetDefault);
			out.addEventListener('dblclick', resetDefault);
			attachScrub(out, input, (v) => commit(v, false));
		}
		syncers.push((preset) => {
			const value = get(preset, spec.path);
			if (isCheck) input.checked = !!value;
			else if (spec.options) {
				if (Array.from(input.options).some((opt) => opt.value === String(value))) input.value = value;
			} else input.value = value;
			if (isRange) out.textContent = Number(value).toFixed(String(spec.input.step).includes('.') ? Math.min(2, String(spec.input.step).split('.')[1].length) : 0);
		});
		return el('label', { className: 'row' }, [el('span', { textContent: spec.label }), input, out]);
	}

	function sec(title, children, extraHead) {
		const head = el('div', { className: 'sec-head' }, [el('span', { textContent: title })]);
		if (extraHead) head.append(extraHead);
		return el('div', { className: 'sec' }, [head, ...children]);
	}

	function syncUI() {
		const preset = fx.getPreset();
		syncers.forEach((sync) => sync(preset));
		if (studio.activeTab === 'Light') renderMatcapSphere();
	}

	function syncStudioUI() {
		studioSyncers.forEach((sync) => sync());
	}

	function buildTopbar() {
		const aspectPills = el('div', { className: 'pill-group' });
		ASPECTS.forEach((name) => {
			const b = btn(name === 'fill' ? 'Fill' : name, () => {
				studio.aspect = name;
				layoutFrame();
				syncStudioUI();
			});
			studioSyncers.push(() => b.classList.toggle('active', studio.aspect === name));
			aspectPills.append(b);
		});

		const pauseBtn = btn('Pause', togglePause);
		const undoBtn = btn('Undo', undo);
		const redoBtn = btn('Redo', redo);
		studioSyncers.push(() => {
			pauseBtn.textContent = paused ? 'Play' : 'Pause';
			pauseBtn.classList.toggle('active', paused);
			undoBtn.disabled = histIdx <= 0;
			redoBtn.disabled = histIdx >= history.length - 1;
		});

		topbar.append(
			el('div', { className: 'brand' }, [el('span', { className: 'brand-mark' }), el('span', { textContent: 'Particle Studio' }), el('span', { className: 'brand-ver', textContent: 'v1.06' })]),
			aspectPills,
			el('div', { className: 'top-group' }, [
				undoBtn,
				redoBtn,
				pauseBtn,
				btn('Invert', invertTones),
				btn('?', () => toggleModal(true), { title: 'Shortcuts (?)' }),
				btn('Export', () => setTab('Export'), { className: 'primary' }),
			])
		);
	}

	function buildRail() {
		const tools = [
			['move', 'Move (M)', () => setTool('move')],
			['orbit', 'Orbit 3D (O)', () => setTool('orbit')],
			['draw', 'Draw / Sculpt (B)', () => setTool('draw')],
			['slice', 'Slice / Cut (K)', () => setTool('slice')],
			['light', 'Light Gizmo (L)', () => setTool('light')],
		];
		tools.forEach(([id, title, fn]) => {
			const b = iconBtn(id, title, fn);
			studioSyncers.push(() => b.classList.toggle('active', studio.tool === id));
			rail.append(b);
		});

		rail.append(el('div', { className: 'rail-sep' }));

		const guidesB = iconBtn('guides', 'Cycle Guides (G)', cycleGuides);
		const snapB = iconBtn('snap', 'Magnetic Snap (S)', toggleSnap);
		const lockB = iconBtn('lock', 'Lock Position (P)', togglePosLock);
		const centerB = iconBtn('center', 'Center Both (0)', () => alignAction('both', 'center'));
		const boundsB = iconBtn('bounds', 'Visual Bounds Box', toggleBounds);
		const hideB = iconBtn('hide', 'Hide UI (H)', toggleUi);

		studioSyncers.push(() => {
			guidesB.classList.toggle('active', studio.guideMode !== 'off');
			snapB.classList.toggle('active', studio.snap);
			lockB.classList.toggle('active', studio.posLocked);
			boundsB.classList.toggle('active', studio.showBounds);
		});
		rail.append(guidesB, snapB, lockB, centerB, boundsB, el('div', { className: 'rail-sep' }), hideB);
	}

	function buildCreateTab() {
		const pane = el('div', { className: 'tab-pane' });
		const srcNav = el('div', { className: 'source-tabs' });
		SOURCES.forEach((name) => {
			const b = btn(name, () => setSourceTab(name));
			sourceBtns[name] = b;
			srcNav.append(b);
		});

		const budgetSlider = el('input', { type: 'range', min: 1500, max: 20000, step: 500, value: studio.cloudBudget });
		const budgetOut = el('output', { textContent: studio.cloudBudget });
		wireLocalRange(budgetSlider, budgetOut, 9000, (v) => String(Math.round(v)), (v) => (studio.cloudBudget = Math.round(v)));
		const cloudStatus = el('div', { className: 'status-line' });
		syncers.push((p) => {
			const err = isCloudShape(p.shape) && FX.shapes[p.shape] ? FX.shapes[p.shape].error : '';
			cloudStatus.classList.toggle('err', !!err);
			if (err) cloudStatus.textContent = err;
			else if (p.cloud && isCloudShape(p.shape)) cloudStatus.textContent = 'Compact ' + p.shape + ' · ' + sizeOf(p.cloud);
			else cloudStatus.textContent = 'No custom shape encoded yet';
		});

		const libPane = el('div', {}, [
			addControl(select('shape', 'Shape', shapeGroups)),
			addControl(range('params.a', 'Param A', 0, 1, 0.01)),
			addControl(range('params.b', 'Param B', 0, 1, 0.01)),
			addControl(range('params.c', 'Param C', 0, 1, 0.01)),
			addControl(number('seed', 'Seed')),
			addControl(range('count', 'Particles', 500, 30000, 500)),
			el('div', { className: 'btns' }, [btn('Randomize (R)', randomize), btn('Reset Shape', () => updateScene({ params: { a: 0.5, b: 0.5, c: 0.5 } }, true))]),
		]);

		const svgArea = el('textarea', { placeholder: 'Paste <svg>...</svg> markup or drop .svg on canvas' });
		const svgMode = el('select');
		['fill', 'outline'].forEach((m) => svgMode.append(el('option', { value: m, textContent: m })));
		const rebuildSvg = async (fresh) => {
			const raw = svgArea.value.trim() || studio.svgOpts.markup;
			if (!raw) return false;
			studio.svgOpts.markup = raw;
			const built = await IMPORTERS.fromSvg(raw, { count: studio.cloudBudget, mode: studio.svgOpts.mode, depth: studio.svgOpts.depth });
			if (built) {
				updateScene(FX.merge(prepareStage('flat', !!fresh), built), true);
				note('SVG built · ' + sizeOf(built.cloud));
				return true;
			}
			note('Invalid SVG markup');
			return false;
		};
		const svgDepth = el('input', { type: 'range', min: 0, max: 0.8, step: 0.02, value: studio.svgOpts.depth });
		const svgDepthOut = el('output', { textContent: studio.svgOpts.depth.toFixed(2) });
		wireLocalRange(svgDepth, svgDepthOut, 0.18, (v) => v.toFixed(2), (v) => (studio.svgOpts.depth = v), () => rebuildSvg(false));
		svgMode.addEventListener('change', () => {
			studio.svgOpts.mode = svgMode.value;
			rebuildSvg(false);
		});
		const svgFile = el('input', { type: 'file', accept: '.svg', style: 'display:none' });
		svgFile.addEventListener('change', () => {
			if (svgFile.files[0]) ingestFile(svgFile.files[0]);
		});
		const svgPane = el('div', {}, [
			svgArea,
			el('label', { className: 'row' }, [el('span', { textContent: 'Sample' }), svgMode, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Extrude' }), svgDepth, svgDepthOut]),
			el('div', { className: 'btns' }, [
				btn('Build SVG', async () => {
					if (!(svgArea.value.trim() || studio.svgOpts.markup)) return note('Paste SVG markup first');
					await rebuildSvg(true);
				}, { className: 'primary' }),
				btn('Upload .svg', () => svgFile.click()),
			]),
			svgFile,
		]);

		const textArea = el('textarea', { value: studio.textOpts.text });
		const fontSel = el('select');
		['system-ui, sans-serif', 'Georgia, serif', 'ui-monospace, monospace', 'Impact, sans-serif'].forEach((f) => fontSel.append(el('option', { value: f, textContent: f.split(',')[0] })));
		const textMode = el('select');
		['fill', 'outline'].forEach((m) => textMode.append(el('option', { value: m, textContent: m })));
		const textDepth = el('input', { type: 'range', min: 0, max: 0.8, step: 0.02, value: studio.textOpts.depth });
		const textDepthOut = el('output', { textContent: studio.textOpts.depth.toFixed(2) });
		const textTrack = el('input', { type: 'range', min: -0.2, max: 0.8, step: 0.02, value: 0 });
		const textTrackOut = el('output', { textContent: '0.00' });
		const textCurve = el('input', { type: 'range', min: -1.4, max: 1.4, step: 0.05, value: 0 });
		const textCurveOut = el('output', { textContent: '0.00' });
		let textTimer = 0;
		const buildText = (immediate) => {
			studio.textOpts.text = textArea.value || 'MONO';
			studio.textOpts.font = fontSel.value;
			studio.textOpts.mode = textMode.value;
			studio.textOpts.depth = Number(textDepth.value);
			studio.textOpts.tracking = Number(textTrack.value);
			studio.textOpts.curve = Number(textCurve.value);
			textDepthOut.textContent = studio.textOpts.depth.toFixed(2);
			textTrackOut.textContent = studio.textOpts.tracking.toFixed(2);
			textCurveOut.textContent = studio.textOpts.curve.toFixed(2);
			const run = () => {
				const built = IMPORTERS.fromText(studio.textOpts.text, Object.assign({ count: studio.cloudBudget }, studio.textOpts));
				if (built) {
					updateScene(FX.merge(prepareStage('flat', false), built), !!immediate);
					if (immediate) note('Typography built · ' + sizeOf(built.cloud));
				}
			};
			clearTimeout(textTimer);
			if (immediate) run();
			else textTimer = setTimeout(run, 80);
		};
		textArea.addEventListener('input', () => buildText(false));
		wireLocalRange(textDepth, textDepthOut, 0.22, (v) => v.toFixed(2), () => buildText(false), () => buildText(true));
		wireLocalRange(textTrack, textTrackOut, 0, (v) => v.toFixed(2), () => buildText(false), () => buildText(true));
		wireLocalRange(textCurve, textCurveOut, 0, (v) => v.toFixed(2), () => buildText(false), () => buildText(true));
		fontSel.addEventListener('change', () => buildText(true));
		textMode.addEventListener('change', () => buildText(true));
		const textPane = el('div', {}, [
			textArea,
			el('label', { className: 'row' }, [el('span', { textContent: 'Font' }), fontSel, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Style' }), textMode, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Extrude' }), textDepth, textDepthOut]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Tracking' }), textTrack, textTrackOut]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Cyl. Wrap' }), textCurve, textCurveOut]),
			el('div', { className: 'btns' }, [btn('Generate 3D Type', () => buildText(true), { className: 'primary' }), btn('Center', () => alignAction('both', 'center'))]),
		]);

		const imgFile = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
		imgFile.addEventListener('change', () => {
			if (imgFile.files[0]) ingestFile(imgFile.files[0]);
		});
		const imgMode = el('select');
		['stipple', 'relief', 'edges'].forEach((m) => imgMode.append(el('option', { value: m, textContent: m })));
		const imgDepth = el('input', { type: 'range', min: 0, max: 1.2, step: 0.05, value: studio.imgOpts.depth });
		const imgDepthOut = el('output', { textContent: studio.imgOpts.depth.toFixed(2) });
		const imgThresh = el('input', { type: 'range', min: 0, max: 0.8, step: 0.02, value: studio.imgOpts.threshold });
		const imgThreshOut = el('output', { textContent: studio.imgOpts.threshold.toFixed(2) });
		const imgInv = el('input', { type: 'checkbox', checked: studio.imgOpts.invert });
		const onImgChange = () => {
			studio.imgOpts.mode = imgMode.value;
			studio.imgOpts.depth = Number(imgDepth.value);
			studio.imgOpts.threshold = Number(imgThresh.value);
			studio.imgOpts.invert = imgInv.checked;
			imgDepthOut.textContent = studio.imgOpts.depth.toFixed(2);
			imgThreshOut.textContent = studio.imgOpts.threshold.toFixed(2);
			resampleImage();
		};
		wireLocalRange(imgDepth, imgDepthOut, 0.45, (v) => v.toFixed(2), (v) => (studio.imgOpts.depth = v), onImgChange);
		wireLocalRange(imgThresh, imgThreshOut, 0.12, (v) => v.toFixed(2), (v) => (studio.imgOpts.threshold = v), onImgChange);
		[imgMode, imgInv].forEach((inp) => inp.addEventListener('change', onImgChange));
		const imgPane = el('div', {}, [
			el('p', { className: 'hint', textContent: 'Drop PNG/JPG/WebP onto canvas or upload below.' }),
			el('label', { className: 'row' }, [el('span', { textContent: 'Mode' }), imgMode, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Relief Z' }), imgDepth, imgDepthOut]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Threshold' }), imgThresh, imgThreshOut]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Invert' }), imgInv, el('output')]),
			el('div', { className: 'btns' }, [btn('Upload Image', () => imgFile.click(), { className: 'primary' }), btn('Resample', resampleImage)]),
			imgFile,
		]);

		const meshFile = el('input', { type: 'file', accept: '.obj,.stl', style: 'display:none' });
		meshFile.addEventListener('change', () => {
			if (meshFile.files[0]) ingestFile(meshFile.files[0]);
		});
		const meshPane = el('div', {}, [
			el('p', { className: 'hint', textContent: 'Pure-JS surface-area triangle sampler for .OBJ and .STL (ASCII or Binary). Drag-and-drop directly onto canvas.' }),
			el('div', { className: 'btns' }, [btn('Upload .OBJ / .STL', () => meshFile.click(), { className: 'primary' }), btn('Fit Center', () => alignAction('both', 'center'))]),
			meshFile,
		]);

		const symSel = el('select');
		[1, 2, 4, 6, 8].forEach((n) => symSel.append(el('option', { value: n, textContent: n === 1 ? 'None' : n === 2 ? 'Mirror 2×' : 'Mandala ' + n + '×' })));
		symSel.addEventListener('input', () => {
			studio.drawSym = Number(symSel.value);
			renderDrawPreview();
			bakeStrokes();
		});
		const latheChk = el('input', { type: 'checkbox' });
		latheChk.addEventListener('input', () => {
			studio.drawLathe = latheChk.checked;
			bakeStrokes();
		});
		const thickRng = el('input', { type: 'range', min: 0.01, max: 0.25, step: 0.01, value: studio.drawThick });
		const thickOut = el('output', { textContent: studio.drawThick.toFixed(2) });
		wireLocalRange(thickRng, thickOut, 0.05, (v) => v.toFixed(2), (v) => (studio.drawThick = v), bakeStrokes);
		const drawPane = el('div', {}, [
			el('p', { className: 'hint', textContent: 'Activate Draw tool (B) and sketch directly on the canvas. Enable Lathe to revolve 360°.' }),
			el('label', { className: 'row' }, [el('span', { textContent: 'Symmetry' }), symSel, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: '360° Lathe' }), latheChk, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Scatter' }), thickRng, thickOut]),
			el('div', { className: 'btns btns-3' }, [
				btn('Draw (B)', () => setTool('draw'), { className: 'primary' }),
				btn('Undo Stroke', () => {
					strokes.pop();
					renderDrawPreview();
					bakeStrokes();
				}),
				btn('Clear', () => {
					strokes = [];
					renderDrawPreview();
					bakeStrokes();
				}),
			]),
		]);

		const fxIn = el('input', { type: 'text', spellcheck: false });
		const fyIn = el('input', { type: 'text', spellcheck: false });
		const fzIn = el('input', { type: 'text', spellcheck: false });
		const fHelp = 'Helpers: clamp mix fract mod smoothstep hash noise3 hypot sign PI TAU';
		const fErr = el('div', { className: 'status-line', textContent: fHelp });
		const applyFormula = () => {
			updateScene({ shape: 'formula', formula: { x: fxIn.value, y: fyIn.value, z: fzIn.value } }, false);
		};
		[fxIn, fyIn, fzIn].forEach((inp) => inp.addEventListener('input', applyFormula));
		syncers.push((p) => {
			if (document.activeElement !== fxIn) fxIn.value = p.formula.x;
			if (document.activeElement !== fyIn) fyIn.value = p.formula.y;
			if (document.activeElement !== fzIn) fzIn.value = p.formula.z;
			const err = p.shape === 'formula' ? FX.shapes.formula.error : '';
			fErr.textContent = err || fHelp;
			fErr.classList.toggle('err', !!err);
		});
		const formulaPane = el('div', {}, [
			el('label', { className: 'row' }, [el('span', { textContent: 'x =' }), fxIn, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'y =' }), fyIn, el('output')]),
			el('label', { className: 'row' }, [el('span', { textContent: 'z =' }), fzIn, el('output')]),
			fErr,
			el(
				'div',
				{ className: 'btns' },
				Object.keys(FORMULA_SNIPPETS).map((name) =>
					btn(name, () => updateScene({ shape: 'formula', formula: FORMULA_SNIPPETS[name] }, true))
				)
			),
		]);

		const sdfArea = el('textarea', { spellcheck: false });
		const sdfErr = el('div', { className: 'status-line' });
		sdfArea.addEventListener('input', () => updateScene({ shape: 'sdf', sdf: sdfArea.value }, false));
		syncers.push((p) => {
			if (document.activeElement !== sdfArea) sdfArea.value = p.sdf;
			const err = p.shape === 'sdf' ? FX.shapes.sdf.error : '';
			sdfErr.textContent = err;
			sdfErr.classList.toggle('err', !!err);
		});
		const sdfPane = el('div', {}, [
			el('p', { className: 'hint', textContent: 'Zero-surface f(x, y, z, a, b, c) = 0 projected analytically.' }),
			sdfArea,
			sdfErr,
			el(
				'div',
				{ className: 'btns' },
				Object.keys(SDF_SNIPPETS).map((name) => btn(name, () => updateScene({ shape: 'sdf', sdf: SDF_SNIPPETS[name] }, true)))
			),
		]);

		Object.assign(sourcePanes, { Library: libPane, SVG: svgPane, Text: textPane, Image: imgPane, Mesh: meshPane, Draw: drawPane, Formula: formulaPane, SDF: sdfPane });

		pane.append(
			sec('Shape Engine', [
				srcNav,
				libPane,
				svgPane,
				textPane,
				imgPane,
				meshPane,
				drawPane,
				formulaPane,
				sdfPane,
				el('label', { className: 'row' }, [el('span', { textContent: 'Cloud Points' }), budgetSlider, budgetOut]),
				cloudStatus,
			]),
			sec('Deformer Stack', [
				addControl(range('mods.twist', 'Twist', -3, 3, 0.05)),
				addControl(range('mods.bend', 'Bend', -2, 2, 0.05)),
				addControl(range('mods.taper', 'Taper', -1, 1, 0.05)),
				addControl(range('mods.spherize', 'Spherize', 0, 1, 0.02)),
				addControl(range('mods.curl', 'Curl Field', 0, 1.5, 0.05)),
				addControl(range('mods.noise', 'Scatter', 0, 0.2, 0.005)),
				addControl(range('mods.radial', 'Radial Array', 1, 12, 1)),
				addControl(range('mods.hollow', 'Core Hollow', 0, 1, 0.02)),
				addControl(range('mods.voxel', 'Voxel Snap', 0, 1, 0.02)),
				addControl(check('mods.mirror', 'Mirror X')),
				el('div', { className: 'btns' }, [
					btn('Reset Deformers', () =>
						updateScene({ mods: { twist: 0, bend: 0, taper: 0, spherize: 0, curl: 0, noise: 0, radial: 1, hollow: 0, voxel: 0, mirror: false } }, true)
					),
					btn('Randomize', randomize),
				]),
			]),
			sec('Gallery Presets', [
				el(
					'div',
					{ className: 'btns' },
					Object.keys(GALLERY).map((name) => btn(name, () => applyPreset(fromGallery(GALLERY[name]))))
				),
			])
		);
		setSourceTab('Library');
		return pane;
	}

	function buildArrangeTab() {
		const pane = el('div', { className: 'tab-pane' });

		const refBounds = btn('Visual Bounds', () => {
			studio.alignRef = 'bounds';
			syncStudioUI();
		});
		const refOrigin = btn('Origin Pivot', () => {
			studio.alignRef = 'origin';
			syncStudioUI();
		});
		studioSyncers.push(() => {
			refBounds.classList.toggle('active', studio.alignRef === 'bounds');
			refOrigin.classList.toggle('active', studio.alignRef === 'origin');
		});

		const alignBar = el('div', { className: 'btns btns-6 align-bar' }, [
			iconBtn('alignL', 'Align Left', () => alignAction('x', 'left'), ''),
			iconBtn('alignCH', 'Center Horizontal', () => alignAction('x', 'center'), ''),
			iconBtn('alignR', 'Align Right', () => alignAction('x', 'right'), ''),
			iconBtn('alignT', 'Align Top', () => alignAction('y', 'top'), ''),
			iconBtn('alignCV', 'Center Vertical', () => alignAction('y', 'center'), ''),
			iconBtn('alignB', 'Align Bottom', () => alignAction('y', 'bottom'), ''),
		]);

		const anchorGrid = el('div', { className: 'anchor-grid' });
		[-1, 0, 1].forEach((ay) => {
			[-1, 0, 1].forEach((ax) => {
				const dot = el('button', {
					className: 'anchor-dot',
					title: (ay < 0 ? 'Top' : ay > 0 ? 'Bottom' : 'Mid') + ' ' + (ax < 0 ? 'Left' : ax > 0 ? 'Right' : 'Center'),
					onclick(e) {
						e.currentTarget.blur();
						anchorPlace(ax, ay);
					},
				});
				syncers.push((p) => {
					const ref = getRefOffset();
					const edge = 0.5 - studio.safeMargin;
					const tx = ax === 0 ? -ref.dx : ax < 0 ? -edge + (studio.alignRef === 'bounds' ? ref.hw - ref.dx : 0) : edge - (studio.alignRef === 'bounds' ? ref.hw + ref.dx : 0);
					const ty = ay === 0 ? -ref.dy : ay < 0 ? -edge + (studio.alignRef === 'bounds' ? ref.hh - ref.dy : 0) : edge - (studio.alignRef === 'bounds' ? ref.hh + ref.dy : 0);
					dot.classList.toggle('active', Math.abs(p.render.x - tx) < 0.015 && Math.abs(p.render.y - ty) < 0.015);
				});
				anchorGrid.append(dot);
			});
		});

		const guideSel = el('select');
		GUIDE_MODES.forEach((m) => guideSel.append(el('option', { value: m, textContent: m })));
		guideSel.addEventListener('input', () => {
			studio.guideMode = guideSel.value;
			renderOverlay();
			syncStudioUI();
		});

		const marginSel = el('select');
		SAFE_MARGINS.forEach((m) => marginSel.append(el('option', { value: m, textContent: Math.round(m * 100) + '%' })));
		marginSel.addEventListener('input', () => {
			studio.safeMargin = Number(marginSel.value);
			renderOverlay();
		});

		const arrScreen = btn('Screen (X/Y)', () => {
			studio.arrowMode = 'screen';
			syncStudioUI();
		});
		const arrDepth = btn('Depth (X/Z)', () => {
			studio.arrowMode = 'depth';
			syncStudioUI();
		});

		const snapChk = el('input', { type: 'checkbox', checked: studio.snap });
		snapChk.addEventListener('input', () => {
			studio.snap = snapChk.checked;
			syncStudioUI();
		});
		const wheelChk = el('input', { type: 'checkbox', checked: studio.wheelZoom });
		wheelChk.addEventListener('input', () => (studio.wheelZoom = wheelChk.checked));

		const posXRow = addControl(range('render.x', 'Pos X', -POS_LIMIT, POS_LIMIT, 0.01));
		const posYRow = addControl(range('render.y', 'Pos Y', -POS_LIMIT, POS_LIMIT, 0.01));
		const posZRow = addControl(range('render.z', 'Depth Z', -Z_LIMIT, Z_LIMIT, 0.05));
		const posRows = [posXRow, posYRow, posZRow];
		const lockPosBtn = btn('Lock Pos (P)', togglePosLock);

		studioSyncers.push(() => {
			guideSel.value = studio.guideMode;
			snapChk.checked = studio.snap;
			arrScreen.classList.toggle('active', studio.arrowMode === 'screen');
			arrDepth.classList.toggle('active', studio.arrowMode === 'depth');
			lockPosBtn.classList.toggle('active', studio.posLocked);
			lockPosBtn.textContent = studio.posLocked ? 'Unlock Pos (P)' : 'Lock Pos (P)';
			posRows.forEach((row) => {
				row.classList.toggle('locked', studio.posLocked);
				row.querySelector('input').disabled = studio.posLocked;
			});
		});

		pane.append(
			sec('Precision Alignment', [
				el('div', { className: 'btns' }, [refBounds, refOrigin]),
				alignBar,
				el('div', { className: 'btns' }, [
					btn('Center Both (0)', () => alignAction('both', 'center'), { className: 'primary' }),
					btn('Half-Slice Toggle', () => updateScene({ mods: { cut: fx.getPreset().mods.cut ? 0 : 0.5 } }, true)),
				]),
				anchorGrid,
			]),
			sec('Transform & 3D Depth', [
				posXRow,
				posYRow,
				posZRow,
				addControl(range('render.zoom', 'Scale', ZOOM_MIN, ZOOM_MAX, 0.05)),
				addControl(range('motion.yaw', 'Yaw', -3.14, 3.14, 0.02)),
				addControl(range('motion.tilt', 'Tilt', -TILT_LIMIT, TILT_LIMIT, 0.02)),
				addControl(range('mods.cut', 'Half-Cut', 0, 0.95, 0.01)),
				addControl(range('mods.cutAngle', 'Cut Angle', -3.14, 3.14, 0.02)),
				el('div', { className: 'btns btns-3' }, [lockPosBtn, btn('Reset Frame', resetFraming), btn('Slice Tool (K)', () => setTool('slice'))]),
			]),
			sec('Guides, Snap & Arrows · Studio Only', [
				el('p', { className: 'hint', textContent: 'Hold Arrows to glide; Shift=fast, Cmd/Ctrl=fine, Alt=suspend snap.' }),
				el('label', { className: 'row' }, [el('span', { textContent: 'Guides' }), guideSel, el('output')]),
				el('label', { className: 'row' }, [el('span', { textContent: 'Safe Margin' }), marginSel, el('output')]),
				el('label', { className: 'row' }, [el('span', { textContent: 'Magnetic Snap' }), snapChk, el('output')]),
				el('label', { className: 'row' }, [el('span', { textContent: 'Wheel Zoom' }), wheelChk, el('output')]),
				el('div', { className: 'btns' }, [arrScreen, arrDepth]),
			])
		);
		return pane;
	}

	function buildLookTab() {
		const pane = el('div', { className: 'tab-pane' });
		pane.append(
			sec('Monochrome Palettes', [
				el('div', { className: 'btns btns-4' }, Object.keys(PALETTES).map((name) => btn(name, () => applyPalette(PALETTES[name])))),
				el('div', { className: 'btns' }, [btn('Random Tones', () => applyPalette(randomMonochrome())), btn('Invert B/W', invertTones)]),
			]),
			sec('Tone Ramp & Surface', [
				addControl(select('color.mode', 'Tone By', COLOR_MODES)),
				addControl(tone('color.stops.0', 'Tone 1')),
				addControl(tone('color.stops.1', 'Tone 2')),
				addControl(tone('color.stops.2', 'Tone 3')),
				addControl(tone('color.stops.3', 'Tone 4')),
				addControl(tone('render.bg', 'Background')),
				addControl(check('render.transparent', 'Transparent')),
			]),
			sec('Editorial Finish & Optics', [
				addControl(select('render.style', 'Dot Style', PARTICLE_STYLES)),
				addControl(range('render.size', 'Point Size', 1, 3, 1)),
				addControl(range('render.contrast', 'Contrast', 0.4, 2.5, 0.05)),
				addControl(range('render.gamma', 'Gamma', 0.4, 2.2, 0.05)),
				addControl(range('render.grain', 'Film Grain', 0, 1, 0.02)),
				addControl(range('render.dof', 'DoF Blur', 0, 1, 0.02)),
				addControl(range('render.focus', 'Focal Plane', -1.5, 1.5, 0.05)),
				addControl(range('render.links', 'Wire Links', 0, 1, 0.05)),
				addControl(range('render.trail', 'Trails', 0, 0.95, 0.01)),
				addControl(check('render.smooth', 'Smooth Splat')),
				addControl(select('render.quality', 'Quality', QUALITIES)),
				addControl(check('render.auto', 'Auto-Adapt')),
			])
		);
		return pane;
	}

	function applyLightPreset(preset) {
		const fresh = FX.clone(FX.defaults.light);
		const clean = FX.clone(preset);
		delete clean.group;
		FX.merge(fresh, clean);
		studio.selectedLight = 0;
		updateScene({ light: fresh }, true);
	}

	function generateLightRig(kind) {
		const fresh = FX.clone(FX.defaults.light);
		fresh.on = true;
		if (kind === 'studio') {
			const keyAz = round2(rand(-1.8, 1.8));
			const keyEl = round2(rand(0.15, 0.85));
			fresh.diffuse = pick(['wrap', 'lambert', 'oren', 'minnaert']);
			fresh.toneMap = pick(['aces', 'reinhard', 'chiaroscuro']);
			fresh.sky = round2(rand(0.06, 0.32));
			fresh.ground = round2(rand(0.02, 0.18));
			fresh.rim = round2(rand(0.25, 1.1));
			fresh.specular = round2(rand(0.3, 1.1));
			fresh.specPower = Math.round(rand(8, 42));
			fresh.rig = [
				mkEmit({ type: pick(['dir', 'dir', 'strip', 'ring']), az: keyAz, el: keyEl, intensity: round2(rand(1.0, 1.65)), wrap: round2(rand(0.15, 0.6)) }),
				mkEmit({ az: round2(keyAz + rand(1.6, 2.8) * (Math.random() < 0.5 ? 1 : -1)), el: round2(rand(-0.3, 0.45)), intensity: round2(Math.random() < 0.28 ? -rand(0.25, 0.65) : rand(0.2, 0.55)), wrap: round2(rand(0.45, 0.85)), spec: 0.2 }),
			];
			if (Math.random() < 0.5) {
				fresh.rig.push(mkEmit({ az: round2(keyAz + Math.PI), el: round2(rand(0.2, 0.6)), intensity: round2(rand(0.45, 1.0)), wrap: 0.25 }));
			}
		} else if (kind === 'kinetic') {
			fresh.toneMap = pick(['aces', 'chiaroscuro', 'solarize']);
			fresh.bloomThresh = round2(rand(0.8, 1.0));
			fresh.bloomBoost = round2(rand(0.35, 0.95));
			fresh.sky = round2(rand(0.05, 0.18));
			fresh.rig = [
				mkEmit({ type: pick(['dir', 'point', 'spot', 'strip']), az: round2(rand(-3, 3)), el: round2(rand(-0.3, 0.7)), intensity: round2(rand(1.1, 1.85)), motion: pick(['orbit', 'lissajous', 'pendulum', 'helix']), rate: round2(rand(0.18, 0.45)), rateY: round2(rand(0.2, 0.55)), amp: round2(rand(0.5, 1.4)), ampY: round2(rand(0.3, 0.8)) }),
				mkEmit({ type: pick(['scan', 'point', 'dir']), az: round2(rand(-3, 3)), el: round2(rand(-0.4, 0.8)), intensity: round2(rand(0.7, 1.6)), motion: pick(['scan', 'orbit', 'drift']), rate: round2(rand(-0.35, 0.35) || 0.25), thick: round2(rand(0.1, 0.28)) }),
			];
			if (Math.random() < 0.6) {
				fresh.gobo = { type: pick(['venetian', 'spokes', 'ripples', 'moire', 'caustics']), scale: round2(rand(2.5, 7)), angle: round2(rand(-1.5, 1.5)), sharp: round2(rand(0.4, 0.8)), speed: round2(rand(0.15, 0.45)), phase: 0, strength: round2(rand(0.55, 0.88)) };
			}
			if (Math.random() < 0.65) {
				fresh.lfos = [{ target: pick(['exposure', 'rim', 'keyInt', 'goboPhase']), wave: pick(['sine', 'flicker', 'heartbeat', 'tri']), rate: round2(rand(0.25, 0.9)), depth: round2(rand(0.25, 0.65)), phase: 0 }];
			}
		} else {
			const cur = fx.getPreset().light;
			FX.merge(fresh, cur);
			fresh.on = true;
			fresh.rig = cur.rig.map((e) =>
				Object.assign({}, e, {
					az: round2(clamp(e.az + rand(-0.4, 0.4), -Math.PI, Math.PI)),
					el: round2(clamp(e.el + rand(-0.2, 0.2), -1, 1)),
					intensity: round2(clamp(e.intensity + rand(-0.25, 0.25), -2, 3)),
					wrap: round2(clamp(e.wrap + rand(-0.15, 0.15), 0, 1)),
				})
			);
			fresh.rim = round2(clamp(cur.rim + rand(-0.2, 0.2), 0, 2));
			fresh.specular = round2(clamp(cur.specular + rand(-0.2, 0.2), 0, 2));
		}
		studio.selectedLight = 0;
		updateScene({ light: fresh }, true);
		note(kind === 'mutate' ? 'Rig mutated' : 'Generated ' + kind + ' rig');
	}

	function buildLightTab() {
		const pane = el('div', { className: 'tab-pane' });

		const sphere = el('canvas', { className: 'matcap-sphere', width: 68, height: 68, title: 'Drag sphere to aim selected light' });
		matcapCtx = sphere.getContext('2d');
		sphere.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) return;
			sphere.setPointerCapture(e.pointerId);
			const aim = (ev) => {
				const r = sphere.getBoundingClientRect();
				const nx = clamp(((ev.clientX - r.left) / r.width) * 2 - 1, -1, 1);
				const ny = clamp(1 - ((ev.clientY - r.top) / r.height) * 2, -1, 1);
				const p = fx.getPreset();
				const rig = p.light.rig.map((em) => Object.assign({}, em));
				const idx = clamp(studio.selectedLight, 0, Math.max(0, rig.length - 1));
				if (!rig[idx]) return;
				rig[idx].az = round2(nx * Math.PI * 0.9);
				rig[idx].el = round2(ny);
				updateScene({ light: { on: true, rig } }, false);
			};
			const up = () => {
				sphere.removeEventListener('pointermove', aim);
				sphere.removeEventListener('pointerup', up);
				sphere.removeEventListener('pointercancel', up);
				recordHistory(true);
			};
			sphere.addEventListener('pointermove', aim);
			sphere.addEventListener('pointerup', up);
			sphere.addEventListener('pointercancel', up);
			aim(e);
		});

		const onBtn = btn('Lights: Off', () => {
			const cur = fx.getPreset().light.on;
			updateScene({ light: { on: !cur } }, true);
		});
		const pauseLBtn = btn('Freeze', () => updateScene({ light: { paused: !fx.getPreset().light.paused } }, true));
		syncers.push((p) => {
			onBtn.textContent = p.light.on ? 'Lights: On' : 'Lights: Off';
			onBtn.classList.toggle('active', p.light.on);
			pauseLBtn.textContent = p.light.paused ? 'Resume' : 'Freeze';
			pauseLBtn.classList.toggle('active', p.light.paused);
		});

		const subNav = el('div', { className: 'light-subtabs' });
		LIGHT_SUBTABS.forEach((name) => {
			const b = btn(name, () => setLightSubTab(name));
			lightSubBtns[name] = b;
			subNav.append(b);
		});

		// --- Rig Sub-Tab ---
		const emitterBar = el('div', { className: 'emitter-bar' });
		const editEmitter = (mutate, imm) => {
			const p = fx.getPreset();
			const rig = p.light.rig.map((em) => Object.assign({}, em));
			const idx = clamp(studio.selectedLight, 0, Math.max(0, rig.length - 1));
			if (!rig[idx]) return;
			mutate(rig[idx], rig, idx);
			updateScene({ light: { on: true, rig } }, !!imm);
		};
		const addEmitter = (overrides) => {
			const p = fx.getPreset();
			if (p.light.rig.length >= 16) return note('Max 16 emitters');
			const rig = p.light.rig.map((em) => Object.assign({}, em));
			rig.push(mkEmit(overrides));
			studio.selectedLight = rig.length - 1;
			updateScene({ light: { on: true, rig } }, true);
		};

		const emControl = (field, label, min, max, step, showFor) => {
			const inp = el('input', { type: 'range', min, max, step });
			const out = el('output');
			const dec = String(step).includes('.') ? Math.min(2, String(step).split('.')[1].length) : 0;
			const setVal = (v, imm) => {
				out.textContent = Number(v).toFixed(dec);
				editEmitter((em) => (em[field] = Number(v)), imm);
			};
			wireLocalRange(inp, out, mkEmit()[field], (v) => Number(v).toFixed(dec), (v) => setVal(v, false), (v) => setVal(v, true));
			const row = el('label', { className: 'row' }, [el('span', { textContent: label }), inp, out]);
			syncers.push((p) => {
				const em = p.light.rig[clamp(studio.selectedLight, 0, Math.max(0, p.light.rig.length - 1))];
				if (!em) return;
				row.style.display = !showFor || showFor.includes(em.type) ? 'grid' : 'none';
				inp.value = em[field];
				out.textContent = Number(em[field]).toFixed(dec);
			});
			return row;
		};

		const emTypeSel = el('select');
		EMITTER_TYPES.forEach((t) => emTypeSel.append(el('option', { value: t, textContent: t })));
		emTypeSel.addEventListener('change', () => editEmitter((em) => (em.type = emTypeSel.value), true));

		const emSoloBtn = btn('Solo', () => editEmitter((em) => (em.solo = !em.solo), true));
		const emMuteBtn = btn('Mute', () => editEmitter((em) => (em.on = !em.on), true));
		const emDupBtn = btn('Dup', () => {
			const p = fx.getPreset();
			const em = p.light.rig[clamp(studio.selectedLight, 0, p.light.rig.length - 1)];
			if (em) addEmitter(Object.assign({}, em, { az: round2(em.az + 0.5) }));
		});
		const emDelBtn = btn('Del', () => {
			const p = fx.getPreset();
			if (p.light.rig.length <= 1) return note('Keep at least 1 light');
			const rig = p.light.rig.map((em) => Object.assign({}, em));
			const idx = clamp(studio.selectedLight, 0, rig.length - 1);
			rig.splice(idx, 1);
			studio.selectedLight = Math.max(0, idx - 1);
			updateScene({ light: { rig } }, true);
		});

		syncers.push((p) => {
			const rig = p.light.rig;
			studio.selectedLight = clamp(studio.selectedLight, 0, Math.max(0, rig.length - 1));
			emitterBar.innerHTML = '';
			rig.forEach((em, idx) => {
				const chip = btn(
					(idx + 1) + ' ' + (em.intensity < 0 ? 'cut' : em.type),
					() => {
						studio.selectedLight = idx;
						syncUI();
						renderOverlay();
					},
					{ className: 'emitter-chip' + (idx === studio.selectedLight ? ' active' : '') + (!em.on ? ' muted' : '') + (em.intensity < 0 ? ' neg' : '') }
				);
				emitterBar.append(chip);
			});
			const sel = rig[studio.selectedLight];
			if (sel) {
				emTypeSel.value = sel.type;
				emSoloBtn.classList.toggle('active', !!sel.solo);
				emMuteBtn.classList.toggle('active', !sel.on);
			}
		});

		const rigPane = el('div', {}, [
			emitterBar,
			el('div', { className: 'btns btns-4' }, [
				btn('+ Dir', () => addEmitter({ type: 'dir', az: round2(rand(-2.5, 2.5)), el: round2(rand(0.1, 0.8)) })),
				btn('+ Point', () => addEmitter({ type: 'point', x: 0.7, y: 0.6, z: 1.2, intensity: 1.5 })),
				btn('+ Spot', () => addEmitter({ type: 'spot', x: 0.4, y: 1.3, z: 1.2, intensity: 1.9 })),
				btn('+ Cut', () => addEmitter({ type: 'dir', az: -1.4, el: 0, intensity: -0.65, spec: 0 })),
			]),
			el('div', { className: 'btns btns-3' }, [
				btn('+ Strip', () => addEmitter({ type: 'strip', az: 1.1, el: 0.4, span: 1.3, intensity: 1.2 })),
				btn('+ Ring', () => addEmitter({ type: 'ring', az: 0.1, el: 0.25, span: 1.1, intensity: 1.2 })),
				btn('+ Scan', () => addEmitter({ type: 'scan', az: 0, el: 0.98, intensity: 1.7, motion: 'scan', rate: 0.3 })),
			]),
			el('div', { className: 'btns btns-4' }, [emSoloBtn, emMuteBtn, emDupBtn, emDelBtn]),
			el('label', { className: 'row' }, [el('span', { textContent: 'Type' }), emTypeSel, el('output')]),
			emControl('intensity', 'Intensity', -2.5, 3.5, 0.05),
			emControl('az', 'Azimuth', -3.14, 3.14, 0.02, ['dir', 'strip', 'ring', 'scan']),
			emControl('el', 'Elevation', -1, 1, 0.02, ['dir', 'strip', 'ring', 'scan']),
			emControl('x', 'Pos X', -2.5, 2.5, 0.05, ['point', 'spot']),
			emControl('y', 'Pos Y', -2.5, 2.5, 0.05, ['point', 'spot']),
			emControl('z', 'Pos Z', -2.5, 2.5, 0.05, ['point', 'spot']),
			emControl('x', 'Plane Off', -1.5, 1.5, 0.02, ['scan']),
			emControl('thick', 'Band Width', 0.03, 0.8, 0.01, ['scan']),
			emControl('wrap', 'Soft Wrap', 0, 1, 0.02, ['dir', 'point', 'spot', 'strip', 'ring']),
			emControl('spec', 'Spec Wt', 0, 2, 0.05, ['dir', 'point', 'spot', 'strip', 'ring']),
			emControl('radius', 'Falloff R', 0.4, 5, 0.1, ['point', 'spot']),
			emControl('cone', 'Cone Ang', 0.12, 1.4, 0.02, ['spot']),
			emControl('soft', 'Penumbra', 0.05, 1, 0.02, ['spot']),
			emControl('span', 'Span / Rad', 0.2, 2.2, 0.05, ['strip', 'ring']),
		]);

		// --- Optics Sub-Tab ---
		const opticsPane = el('div', {}, [
			addControl(select('light.diffuse', 'Diffuse', DIFFUSE_MODELS)),
			addControl(range('light.roughness', 'Roughness', 0, 1, 0.02)),
			addControl(range('light.toonSteps', 'Toon Bands', 2, 10, 1)),
			addControl(range('light.toonSoft', 'Toon Edge', 0.01, 0.5, 0.01)),
			addControl(range('light.specular', 'Specular', 0, 2.5, 0.05)),
			addControl(range('light.specPower', 'Gloss Exp', 2, 80, 1)),
			addControl(range('light.aniso', 'Anisotropy', -0.9, 0.9, 0.05)),
			addControl(range('light.rim', 'Rim Halo', 0, 2.5, 0.05)),
			addControl(range('light.rimPower', 'Rim Falloff', 0.5, 6, 0.1)),
			addControl(check('light.rimInvert', 'Dark Contour')),
			addControl(range('light.sss', 'Backlit SSS', 0, 1.8, 0.05)),
			addControl(range('light.sky', 'Sky Fill', 0, 1.2, 0.02)),
			addControl(range('light.ground', 'Ground Fill', 0, 1.2, 0.02)),
			addControl(range('light.horizon', 'Horizon Tilt', -1.5, 1.5, 0.05)),
			addControl(range('light.fog', 'Depth Fog', 0, 1.2, 0.02)),
			addControl(check('light.fogInvert', 'Mist White')),
			addControl(select('light.normalMode', 'Normals', NORMAL_MODES)),
			addControl(range('light.normalJitter', 'Facet Jitter', 0, 0.8, 0.02)),
			addControl(select('light.toneMap', 'Tone Curve', TONE_MAPS)),
			addControl(range('light.solarize', 'Solarize Pt', 0.15, 0.95, 0.02)),
		]);

		// --- Animate Sub-Tab ---
		const emMotSel = el('select');
		LIGHT_MOTIONS.forEach((m) => emMotSel.append(el('option', { value: m, textContent: m })));
		emMotSel.addEventListener('change', () => editEmitter((em) => (em.motion = emMotSel.value), true));
		syncers.push((p) => {
			const em = p.light.rig[clamp(studio.selectedLight, 0, Math.max(0, p.light.rig.length - 1))];
			if (em) emMotSel.value = em.motion;
		});

		const loopSyncBtn = btn('Loop Sync: Off', () => {
			const cur = fx.getPreset().light.loopSec;
			updateScene({ light: { loopSec: cur > 0 ? 0 : studio.loopSec } }, true);
		});
		syncers.push((p) => {
			loopSyncBtn.textContent = p.light.loopSec > 0 ? 'Loop Sync: ' + p.light.loopSec + 's' : 'Loop Sync: Off';
			loopSyncBtn.classList.toggle('active', p.light.loopSec > 0);
		});

		const lfoRack = el('div');
		let lastLfoSig = '';
		const editLfo = (idx, mutate, imm) => {
			const p = fx.getPreset();
			const lfos = p.light.lfos.map((l) => Object.assign({}, l));
			if (!lfos[idx]) return;
			mutate(lfos[idx], lfos);
			updateScene({ light: { on: true, lfos } }, !!imm);
		};
		const renderLfos = (lfos) => {
			const sig = lfos.map((l) => l.target + ':' + l.wave).join('|') + '#' + lfos.length;
			if (sig === lastLfoSig) return;
			lastLfoSig = sig;
			lfoRack.innerHTML = '';
			if (!lfos.length) {
				lfoRack.append(el('p', { className: 'hint', textContent: 'No LFO modulators active. Add one to pulse, strobe, or flicker any light parameter.' }));
				return;
			}
			lfos.forEach((lfo, idx) => {
				const tSel = el('select');
				LFO_TARGETS.forEach((t) => tSel.append(el('option', { value: t, textContent: t, selected: t === lfo.target })));
				tSel.addEventListener('change', () => editLfo(idx, (o) => (o.target = tSel.value), true));
				const wSel = el('select');
				LFO_WAVES.forEach((w) => wSel.append(el('option', { value: w, textContent: w, selected: w === lfo.wave })));
				wSel.addEventListener('change', () => editLfo(idx, (o) => (o.wave = wSel.value), true));

				const rIn = el('input', { type: 'range', min: 0.05, max: 5, step: 0.05, value: lfo.rate });
				const rOut = el('output', { textContent: Number(lfo.rate).toFixed(2) });
				wireLocalRange(rIn, rOut, 0.25, (v) => v.toFixed(2), (v) => editLfo(idx, (o) => (o.rate = v), false), (v) => editLfo(idx, (o) => (o.rate = v), true));

				const dIn = el('input', { type: 'range', min: -1.5, max: 1.5, step: 0.05, value: lfo.depth });
				const dOut = el('output', { textContent: Number(lfo.depth).toFixed(2) });
				wireLocalRange(dIn, dOut, 0.35, (v) => v.toFixed(2), (v) => editLfo(idx, (o) => (o.depth = v), false), (v) => editLfo(idx, (o) => (o.depth = v), true));

				const pIn = el('input', { type: 'range', min: 0, max: 1, step: 0.02, value: lfo.phase });
				const pOut = el('output', { textContent: Number(lfo.phase).toFixed(2) });
				wireLocalRange(pIn, pOut, 0, (v) => v.toFixed(2), (v) => editLfo(idx, (o) => (o.phase = v), false), (v) => editLfo(idx, (o) => (o.phase = v), true));

				lfoRack.append(
					el('div', { className: 'lfo-card' }, [
						el('div', { className: 'lfo-head' }, [
							tSel,
							wSel,
							btn('×', () => editLfo(idx, (_, arr) => arr.splice(idx, 1), true)),
						]),
						el('label', { className: 'row' }, [el('span', { textContent: 'Rate Hz' }), rIn, rOut]),
						el('label', { className: 'row' }, [el('span', { textContent: 'Depth' }), dIn, dOut]),
						el('label', { className: 'row' }, [el('span', { textContent: 'Phase' }), pIn, pOut]),
					])
				);
			});
		};
		syncers.push((p) => renderLfos(p.light.lfos));

		const animPane = el('div', {}, [
			el('p', { className: 'hint', textContent: 'Motion driver for selected light #' + (studio.selectedLight + 1) + ' (select light in Rig or Gizmo).' }),
			el('label', { className: 'row' }, [el('span', { textContent: 'Path' }), emMotSel, el('output')]),
			emControl('rate', 'Rate Hz', -2, 2, 0.02),
			emControl('rateY', 'Rate Y Hz', -2, 2, 0.02),
			emControl('amp', 'Amp X', 0, 3.14, 0.05),
			emControl('ampY', 'Amp Y', 0, 1.5, 0.05),
			emControl('phase', 'Phase', -3.14, 3.14, 0.05),
			el('div', { className: 'btns' }, [
				loopSyncBtn,
				btn('Reset Clock', () => fx.resetLightTime()),
			]),
			el('div', { className: 'btns' }, [
				btn('+ Add LFO', () => {
					const p = fx.getPreset();
					if (p.light.lfos.length >= 8) return note('Max 8 LFOs');
					const lfos = p.light.lfos.map((l) => Object.assign({}, l));
					lfos.push({ target: 'exposure', wave: 'sine', rate: 0.35, depth: 0.4, phase: 0 });
					updateScene({ light: { on: true, lfos } }, true);
				}, { className: 'primary' }),
				btn('Clear LFOs', () => updateScene({ light: { lfos: [] } }, true)),
			]),
			lfoRack,
		]);

		// --- FX Sub-Tab ---
		const exprArea = el('textarea', { spellcheck: false, placeholder: 'Zero-eval math shader, e.g. lit * (0.6 + 0.4 * sin(x*10 + t*3))' });
		const exprStat = el('div', { className: 'status-line' });
		exprArea.addEventListener('input', () => updateScene({ light: { on: true, expr: exprArea.value } }, false));
		syncers.push((p) => {
			if (document.activeElement !== exprArea) exprArea.value = p.light.expr;
			const ls = fx.lightState();
			if (ls.err) {
				exprStat.textContent = ls.err;
				exprStat.classList.add('err');
			} else if (ls.ops > 0) {
				exprStat.textContent = 'VM OK · ' + ls.ops + '/' + ls.maxOps + ' ops · ' + (ls.spatial ? 'spatial' : 'octahedral');
				exprStat.classList.remove('err');
			} else {
				exprStat.textContent = 'Vars: x y z nx ny nz d t lit i n · sin cos abs pow clamp mix smoothstep noise';
				exprStat.classList.remove('err');
			}
		});

		const fxPane = el('div', {}, [
			addControl(range('light.bloomBoost', 'Spec Bloom', 0, 1.8, 0.05)),
			addControl(range('light.bloomThresh', 'Bloom Thresh', 0.3, 2, 0.05)),
			addControl(select('light.gobo.type', 'Gobo Mask', GOBO_TYPES)),
			addControl(range('light.gobo.strength', 'Gobo Mix', 0, 1, 0.02)),
			addControl(range('light.gobo.scale', 'Gobo Scale', 1, 18, 0.2)),
			addControl(range('light.gobo.angle', 'Gobo Angle', -3.14, 3.14, 0.05)),
			addControl(range('light.gobo.sharp', 'Gobo Sharp', 0.05, 1, 0.02)),
			addControl(range('light.gobo.speed', 'Gobo Scroll', -2, 2, 0.02)),
			addControl(range('light.gobo.phase', 'Gobo Phase', -3.14, 3.14, 0.05)),
			el('div', { className: 'sec-head', style: 'margin-top:8px' }, [
				el('span', { textContent: 'Custom Light Shader (Zero-Eval)' }),
				btn('Clear', () => updateScene({ light: { expr: '' } }, true)),
			]),
			exprArea,
			exprStat,
			el(
				'div',
				{ className: 'btns' },
				Object.keys(LIGHT_SHADER_SNIPPETS).map((name) =>
					btn(name, () => updateScene({ light: { on: true, expr: LIGHT_SHADER_SNIPPETS[name] } }, true))
				)
			),
		]);

		// --- Presets Sub-Tab ---
		const presetGroups = ['Studio', 'Cinematic', 'Kinetic'];
		const presetBlocks = presetGroups.map((grp) =>
			sec(grp, [
				el(
					'div',
					{ className: 'btns' },
					Object.keys(LIGHT_PRESETS)
						.filter((k) => LIGHT_PRESETS[k].group === grp)
						.map((name) => btn(name, () => applyLightPreset(LIGHT_PRESETS[name])))
				),
			])
		);
		const presetsPane = el('div', {}, [
			el('div', { className: 'btns btns-3' }, [
				btn('New Studio', () => generateLightRig('studio'), { className: 'primary' }),
				btn('New Kinetic', () => generateLightRig('kinetic')),
				btn('Mutate', () => generateLightRig('mutate')),
			]),
			...presetBlocks,
		]);

		Object.assign(lightSubPanes, { Rig: rigPane, Optics: opticsPane, Animate: animPane, FX: fxPane, Presets: presetsPane });

		pane.append(
			sec(
				'Master Lighting',
				[
					el('div', { className: 'light-head' }, [
						sphere,
						el('div', {}, [
							el('div', { className: 'btns' }, [onBtn, btn('Gizmo (L)', () => setTool('light'))]),
							el('div', { className: 'btns' }, [pauseLBtn, btn('Mutate', () => generateLightRig('mutate'))]),
						]),
					]),
					addControl(range('light.exposure', 'Exposure', 0.2, 2.5, 0.05)),
					addControl(range('light.yaw', 'Rig Yaw', -3.14, 3.14, 0.02)),
					addControl(range('light.pitch', 'Rig Pitch', -1.4, 1.4, 0.02)),
					addControl(range('light.speed', 'Anim Speed', 0, 3, 0.05)),
					subNav,
					rigPane,
					opticsPane,
					animPane,
					fxPane,
					presetsPane,
				]
			)
		);
		setLightSubTab('Rig');
		return pane;
	}

	function buildMotionTab() {
		const pane = el('div', { className: 'tab-pane' });
		const loopSlider = el('input', { type: 'range', min: 2, max: 12, step: 1, value: studio.loopSec });
		const loopOut = el('output', { textContent: studio.loopSec + 's' });
		wireLocalRange(loopSlider, loopOut, 4, (v) => Math.round(v) + 's', (v) => (studio.loopSec = Math.round(v)));

		pane.append(
			sec('Kinetic Motion', [
				addControl(range('motion.speed', 'Master Speed', 0, 3, 0.05)),
				addControl(range('motion.spin', 'Orbit Spin', -2, 2, 0.05)),
				addControl(range('motion.swirl', 'Vortex Swirl', 0, 4, 0.05)),
				addControl(range('motion.wave', 'Wave Drift', 0, 0.5, 0.01)),
				addControl(range('motion.pulse', 'Breath Pulse', 0, 0.3, 0.01)),
				addControl(range('motion.morph', 'Morph Ease', 1, 20, 0.5)),
			]),
			sec('Loop & Playback', [
				el('label', { className: 'row' }, [el('span', { textContent: 'Loop Length' }), loopSlider, loopOut]),
				el('div', { className: 'btns' }, [
					btn('Freeze / Play', togglePause),
					btn('Record WebM', recordWebm, { className: 'primary' }),
				]),
			])
		);
		return pane;
	}

	function buildExportTab() {
		const pane = el('div', { className: 'tab-pane' });
		const projList = el('div');

		function renderProjects() {
			projList.innerHTML = '';
			const items = readProjects();
			if (!items.length) {
				projList.append(el('p', { className: 'hint', textContent: 'No saved projects yet.' }));
				return;
			}
			items.forEach((item, idx) => {
				projList.append(
					el('div', { className: 'proj-item' }, [
						btn(item.name, () => {
							applyPreset(item.preset);
							note('Loaded: ' + item.name);
						}),
						btn('×', () => {
							const next = readProjects();
							next.splice(idx, 1);
							writeProjects(next);
							renderProjects();
						}),
					])
				);
			});
		}

		pane.append(
			sec('Print & Media Exports', [
				el('div', { className: 'btns btns-3' }, [
					btn('PNG 1×', () => exportPng(1)),
					btn('PNG 2×', () => exportPng(2)),
					btn('PNG 4×', () => exportPng(4)),
				]),
				el('div', { className: 'btns' }, [
					btn('Vector SVG', exportSvg, { className: 'primary' }),
					btn('WebM Loop', recordWebm),
				]),
			]),
			(() => {
				const inlineBtn = btn('Inline', () => {
					studio.exportMode = 'inline';
					syncStudioUI();
				});
				const extBtn = btn('External File', () => {
					studio.exportMode = 'external';
					syncStudioUI();
				});
				const exportStat = el('div', { className: 'status-line' });
				const refreshExportStat = () => {
					inlineBtn.classList.toggle('active', studio.exportMode === 'inline');
					extBtn.classList.toggle('active', studio.exportMode === 'external');
					const exp = exportPreset();
					const presetKb = sizeOf(JSON.stringify(exp));
					exportStat.textContent =
						studio.exportMode === 'external'
							? 'Zero inline data · pair with ' + EXTERNAL_PRESET_FILE + ' (' + presetKb + ')'
							: 'Preset data: ' + presetKb + ' · shape: ' + (exp.shape || FX.defaults.shape);
				};
				syncers.push(refreshExportStat);
				studioSyncers.push(refreshExportStat);
				return sec('Self-Contained Code Exports', [
					el('p', { className: 'hint', textContent: 'Zero dependencies. Studio guides, snap, and aspect frame are never exported.' }),
					el('div', { className: 'btns' }, [inlineBtn, extBtn]),
					exportStat,
					el('div', { className: 'btns' }, [
						btn('Copy <script>', () => copyText(snippet(false), 'Copied <script>')),
						btn('Copy <particle-fx>', () => copyText(snippet(true), 'Copied <particle-fx>')),
						btn('Download .HTML', () => downloadText('particle-fx.html', pageHtml(), 'text/html')),
						btn('Download .JSON', () => downloadText(EXTERNAL_PRESET_FILE, JSON.stringify(exportPreset()), 'application/json')),
						btn('Copy Share Link', async () => {
							const encoded = await encodeShareHash(exportPreset());
							if (encoded.length > SHARE_HASH_MAX) {
								note('Preset too large for URL · use Download .HTML or JSON');
								return;
							}
							copyText(location.href.split('#')[0] + '#' + encoded, 'Copied Share Link');
						}),
						btn('Copy Preset JSON', () => copyText(JSON.stringify(exportPreset()))),
						btn('Import JSON', importJson),
					]),
				]);
			})(),
			sec(
				'Local Project Library',
				[projList],
				btn('Save Current', () => {
					const name = prompt('Project name', fx.getPreset().shape + ' ' + new Date().toLocaleTimeString());
					if (!name) return;
					const list = readProjects();
					list.unshift({ name: name.trim(), preset: exportPreset() });
					writeProjects(list.slice(0, 24));
					renderProjects();
					note('Saved project');
				})
			)
		);
		renderProjects();
		return pane;
	}

	function buildPanel() {
		const tabBar = el('div', { className: 'tab-bar' });
		const tabBody = el('div', { className: 'tab-body' });

		const builders = {
			Create: buildCreateTab,
			Arrange: buildArrangeTab,
			Look: buildLookTab,
			Light: buildLightTab,
			Motion: buildMotionTab,
			Export: buildExportTab,
		};

		TABS.forEach((name) => {
			const b = btn(name, () => setTab(name), { className: 'tab-btn' });
			tabBtns[name] = b;
			tabBar.append(b);
			const pane = builders[name]();
			tabPanes[name] = pane;
			tabBody.append(pane);
		});

		panel.append(tabBar, tabBody);
		setTab('Create');
	}

	new ResizeObserver(layoutFrame).observe(stage);

	setInterval(() => {
		const s = fx.stats();
		const aspectTag = studio.aspect === 'fill' ? '' : ' · ' + studio.aspect;
		stats.textContent = Math.round(s.fps) + ' fps · ' + s.n + ' pts' + aspectTag + ' · ' + s.w + '×' + s.h;
		if (studio.showBounds || studio.tool === 'light') renderOverlay();
		if (studio.activeTab === 'Light') renderMatcapSphere();
	}, STATS_MS);

	buildTopbar();
	buildRail();
	buildPanel();
	syncUI();
	syncStudioUI();
	recordHistory(true);
	if (location.hash.startsWith('#z1:')) {
		decodeCompressedHash(location.hash.slice(1))
			.then((preset) => {
				if (preset) applyPreset(preset);
			})
			.catch(() => note('Invalid compressed share link'));
	}
})();
