// Studio-only universal shape importers: turn Typography, SVGs, Images/Depth-Maps,
// 3D .obj/.stl Meshes, and Freehand/Lathe Sculpt Strokes into compact 12-bit point clouds.
function createShapeImporters() {
	const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
	const CLOUD_MAX = 4095;
	const CLOUD_SPAN = 3;
	const CLOUD_HALF = 1.5;
	const TARGET_RADIUS = 1.12;
	const LUMA_R = 0.299;
	const LUMA_G = 0.587;
	const LUMA_B = 0.114;
	const RASTER_MAX = 320;
	const EDGE_THRESHOLD = 42;

	function clamp(v, lo, hi) {
		return v < lo ? lo : v > hi ? hi : v;
	}

	function encodeCloud(points, opts) {
		if (!points || !points.length) return '';
		const preserve = !!(opts && opts.preserveSpace);
		let cx = 0;
		let cy = 0;
		let cz = 0;
		let scale = 1;
		if (!preserve) {
			let minX = Infinity;
			let maxX = -Infinity;
			let minY = Infinity;
			let maxY = -Infinity;
			let minZ = Infinity;
			let maxZ = -Infinity;
			for (let i = 0; i < points.length; i++) {
				const pt = points[i];
				if (pt[0] < minX) minX = pt[0];
				if (pt[0] > maxX) maxX = pt[0];
				if (pt[1] < minY) minY = pt[1];
				if (pt[1] > maxY) maxY = pt[1];
				if (pt[2] < minZ) minZ = pt[2];
				if (pt[2] > maxZ) maxZ = pt[2];
			}
			cx = (minX + maxX) / 2;
			cy = (minY + maxY) / 2;
			cz = (minZ + maxZ) / 2;
			const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-5);
			scale = (TARGET_RADIUS * 2) / span;
		}
		const chunks = new Array(points.length);
		for (let i = 0; i < points.length; i++) {
			const pt = points[i];
			const x = clamp((pt[0] - cx) * scale, -CLOUD_HALF, CLOUD_HALF);
			const y = clamp((pt[1] - cy) * scale, -CLOUD_HALF, CLOUD_HALF);
			const z = clamp((pt[2] - cz) * scale, -CLOUD_HALF, CLOUD_HALF);
			const ix = Math.round(((x + CLOUD_HALF) / CLOUD_SPAN) * CLOUD_MAX);
			const iy = Math.round(((y + CLOUD_HALF) / CLOUD_SPAN) * CLOUD_MAX);
			const iz = Math.round(((z + CLOUD_HALF) / CLOUD_SPAN) * CLOUD_MAX);
			chunks[i] = B64[ix >> 6] + B64[ix & 63] + B64[iy >> 6] + B64[iy & 63] + B64[iz >> 6] + B64[iz & 63];
		}
		return chunks.join('');
	}

	function sampleCanvasMask(canvas, opts) {
		opts = opts || {};
		const count = Math.max(400, opts.count || 8000);
		const depth = opts.depth !== undefined ? opts.depth : 0.16;
		const mode = opts.mode || 'fill';
		const w = canvas.width;
		const h = canvas.height;
		const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
		const active = [];
		const lumAt = (x, y) => {
			if (x < 0 || y < 0 || x >= w || y >= h) return 0;
			const k = (y * w + x) * 4;
			const a = data[k + 3] / 255;
			return (LUMA_R * data[k] + LUMA_G * data[k + 1] + LUMA_B * data[k + 2]) * a;
		};
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const l = lumAt(x, y);
				if (mode === 'outline') {
					const gx = lumAt(x + 1, y) - lumAt(x - 1, y);
					const gy = lumAt(x, y + 1) - lumAt(x, y - 1);
					if (Math.hypot(gx, gy) > EDGE_THRESHOLD) active.push([x, y, l]);
				} else if (l > 30) {
					active.push([x, y, l]);
				}
			}
		}
		if (!active.length) return '';
		const curve = opts.curve || 0;
		const pts = [];
		const scale = 2 / Math.max(w, h);
		for (let i = 0; i < count; i++) {
			const cell = active[Math.floor(Math.random() * active.length)];
			let px = (cell[0] + Math.random() - w / 2) * scale;
			const py = -(cell[1] + Math.random() - h / 2) * scale;
			let pz = (Math.random() - 0.5) * depth;
			if (Math.abs(curve) > 0.01) {
				const r = 1 / curve;
				const ang = px * curve;
				px = Math.sin(ang) * r;
				pz += (Math.cos(ang) - 1) * r;
			}
			pts.push([px, py, pz]);
		}
		return encodeCloud(pts);
	}

	function fromText(text, opts) {
		opts = opts || {};
		const lines = String(text || 'MONO')
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean);
		if (!lines.length) return '';
		const weight = opts.weight || '700';
		const font = opts.font || 'system-ui, sans-serif';
		const tracking = opts.tracking || 0;
		const size = 96;
		const lineH = size * (opts.lineHeight || 1.15);
		const pad = 28;
		const c = document.createElement('canvas');
		const ctx = c.getContext('2d');
		ctx.font = weight + ' ' + size + 'px ' + font;
		if ('letterSpacing' in ctx) ctx.letterSpacing = tracking * 0.4 + 'em';
		const trackPad = Math.max(0, tracking) * size * 0.35;
		const maxW = Math.max(...lines.map((line) => ctx.measureText(line).width + trackPad * line.length), size);
		c.width = Math.min(560, Math.ceil(maxW + pad * 2));
		c.height = Math.min(420, Math.ceil(lines.length * lineH + pad * 2));
		const fit = Math.min((c.width - pad * 2) / maxW, (c.height - pad * 2) / (lines.length * lineH), 1);
		ctx.fillStyle = '#000000';
		ctx.fillRect(0, 0, c.width, c.height);
		ctx.font = weight + ' ' + Math.round(size * fit) + 'px ' + font;
		if ('letterSpacing' in ctx) ctx.letterSpacing = tracking * 0.4 + 'em';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const startY = c.height / 2 - ((lines.length - 1) * lineH * fit) / 2;
		lines.forEach((line, idx) => {
			const y = startY + idx * lineH * fit;
			if (opts.mode === 'outline') {
				ctx.strokeStyle = '#ffffff';
				ctx.lineWidth = Math.max(2, Math.round(size * fit * 0.04));
				ctx.strokeText(line, c.width / 2, y);
			} else {
				ctx.fillStyle = '#ffffff';
				ctx.fillText(line, c.width / 2, y);
			}
		});
		return sampleCanvasMask(c, {
			count: opts.count || 9000,
			depth: opts.depth !== undefined ? opts.depth : 0.22,
			curve: opts.curve || 0,
			mode: 'fill',
		});
	}

	function sanitizeSvg(markup) {
		const doc = new DOMParser().parseFromString(String(markup || ''), 'image/svg+xml');
		const svg = doc.querySelector('svg');
		if (!svg) return null;
		doc.querySelectorAll('script, foreignObject').forEach((n) => n.remove());
		const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
		const vbW = vb.length === 4 && vb[2] > 0 ? vb[2] : 0;
		const vbH = vb.length === 4 && vb[3] > 0 ? vb[3] : 0;
		svg.querySelectorAll('*').forEach((node) => {
			Array.from(node.attributes).forEach((attr) => {
				if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
			});
			const tag = node.tagName.toLowerCase();
			if (tag === 'rect' && vbW && vbH) {
				const rw = parseFloat(node.getAttribute('width'));
				const rh = parseFloat(node.getAttribute('height'));
				const pctW = node.getAttribute('width') === '100%';
				const pctH = node.getAttribute('height') === '100%';
				if ((pctW || rw >= vbW * 0.98) && (pctH || rh >= vbH * 0.98) && node.getAttribute('fill') !== 'none') {
					node.remove();
					return;
				}
			}
			const style = node.getAttribute('style') || '';
			const fillNone = node.getAttribute('fill') === 'none' || /fill\s*:\s*none/i.test(style);
			const hasStroke = (node.getAttribute('stroke') && node.getAttribute('stroke') !== 'none') || /stroke\s*:\s*(?!none)/i.test(style);
			if (style) {
				node.setAttribute(
					'style',
					style.replace(/(fill|stroke)\s*:\s*([^;]+)/gi, (m, prop, val) => (/none/i.test(val) ? m : prop + ':#ffffff'))
				);
			}
			if (!fillNone) node.setAttribute('fill', '#ffffff');
			if (hasStroke) node.setAttribute('stroke', '#ffffff');
		});
		if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
		if (!svg.getAttribute('width') || !svg.getAttribute('height')) {
			const aspect = vbW && vbH ? vbW / vbH : 1;
			svg.setAttribute('width', String(aspect >= 1 ? 512 : Math.max(64, Math.round(512 * aspect))));
			svg.setAttribute('height', String(aspect >= 1 ? Math.max(64, Math.round(512 / aspect)) : 512));
		}
		return new XMLSerializer().serializeToString(svg);
	}

	function fromSvg(markup, opts) {
		opts = opts || {};
		const clean = sanitizeSvg(markup);
		if (!clean) return Promise.resolve('');
		return new Promise((resolve) => {
			const url = URL.createObjectURL(new Blob([clean], { type: 'image/svg+xml' }));
			const img = new Image();
			img.onload = () => {
				const c = document.createElement('canvas');
				const ratio = img.width && img.height ? img.width / img.height : 1;
				c.width = ratio >= 1 ? RASTER_MAX : Math.max(64, Math.round(RASTER_MAX * ratio));
				c.height = ratio >= 1 ? Math.max(64, Math.round(RASTER_MAX / ratio)) : RASTER_MAX;
				const ctx = c.getContext('2d');
				ctx.drawImage(img, 0, 0, c.width, c.height);
				URL.revokeObjectURL(url);
				resolve(sampleCanvasMask(c, { count: opts.count || 9000, depth: opts.depth !== undefined ? opts.depth : 0.18, mode: opts.mode || 'fill' }));
			};
			img.onerror = () => {
				URL.revokeObjectURL(url);
				resolve('');
			};
			img.src = url;
		});
	}

	function fromImage(fileOrImg, opts) {
		opts = opts || {};
		const load =
			fileOrImg instanceof HTMLImageElement
				? Promise.resolve(fileOrImg)
				: new Promise((resolve) => {
						const url = URL.createObjectURL(fileOrImg);
						const img = new Image();
						img.onload = () => {
							URL.revokeObjectURL(url);
							resolve(img);
						};
						img.onerror = () => {
							URL.revokeObjectURL(url);
							resolve(null);
						};
						img.src = url;
				  });
		return load.then((img) => {
			if (!img) return '';
			const scale = Math.min(1, RASTER_MAX / Math.max(img.width, img.height, 1));
			const w = Math.max(16, Math.round(img.width * scale));
			const h = Math.max(16, Math.round(img.height * scale));
			const c = document.createElement('canvas');
			c.width = w;
			c.height = h;
			const ctx = c.getContext('2d');
			ctx.drawImage(img, 0, 0, w, h);
			const data = ctx.getImageData(0, 0, w, h).data;
			const lum = new Float32Array(w * h);
			for (let k = 0; k < w * h; k++) {
				const a = data[k * 4 + 3] / 255;
				let l = (LUMA_R * data[k * 4] + LUMA_G * data[k * 4 + 1] + LUMA_B * data[k * 4 + 2]) / 255;
				if (opts.invert) l = 1 - l;
				lum[k] = l * a;
			}
			const count = Math.max(400, opts.count || 10000);
			const mode = opts.mode || 'stipple';
			const depth = opts.depth !== undefined ? opts.depth : 0.45;
			const thresh = opts.threshold !== undefined ? opts.threshold : 0.12;
			const pts = [];
			const s = 2 / Math.max(w, h);
			if (mode === 'relief') {
				let passing = 0;
				for (let k = 0; k < w * h; k++) if (lum[k] >= thresh) passing++;
				if (!passing) return '';
				const step = Math.max(1, Math.sqrt(passing / count));
				for (let y = 0; y < h; y += step) {
					for (let x = 0; x < w; x += step) {
						const ix = Math.min(w - 1, Math.floor(x));
						const iy = Math.min(h - 1, Math.floor(y));
						const l = lum[iy * w + ix];
						if (l < thresh) continue;
						pts.push([(x - w / 2) * s, -(y - h / 2) * s, (l - 0.5) * depth]);
					}
				}
			} else if (mode === 'edges') {
				const edges = [];
				for (let y = 1; y < h - 1; y++) {
					for (let x = 1; x < w - 1; x++) {
						const gx = lum[y * w + x + 1] - lum[y * w + x - 1];
						const gy = lum[(y + 1) * w + x] - lum[(y - 1) * w + x];
						const mag = Math.hypot(gx, gy);
						if (mag > Math.max(0.08, thresh)) edges.push([x, y, mag]);
					}
				}
				if (!edges.length) return '';
				for (let i = 0; i < count; i++) {
					const e = edges[Math.floor(Math.random() * edges.length)];
					pts.push([(e[0] + Math.random() - w / 2) * s, -(e[1] + Math.random() - h / 2) * s, (e[2] - 0.3) * depth * 0.4]);
				}
			} else {
				const cdf = new Float32Array(w * h);
				let total = 0;
				for (let k = 0; k < w * h; k++) {
					const weight = lum[k] > thresh ? lum[k] * lum[k] : 0;
					total += weight;
					cdf[k] = total;
				}
				if (total <= 0) return '';
				for (let i = 0; i < count; i++) {
					const target = Math.random() * total;
					let lo = 0;
					let hi = cdf.length - 1;
					while (lo < hi) {
						const mid = (lo + hi) >> 1;
						if (cdf[mid] < target) lo = mid + 1;
						else hi = mid;
					}
					const x = lo % w;
					const y = Math.floor(lo / w);
					pts.push([(x + Math.random() - w / 2) * s, -(y + Math.random() - h / 2) * s, (lum[lo] - 0.5) * depth]);
				}
			}
			return encodeCloud(pts);
		});
	}

	function isFinitePt(pt) {
		return pt && isFinite(pt[0]) && isFinite(pt[1]) && isFinite(pt[2]);
	}

	function parseObj(text) {
		const verts = [];
		const tris = [];
		const lines = String(text || '').split(/\r?\n/);
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i].trim();
			if (/^v\s+/.test(line)) {
				const p = line.split(/\s+/);
				if (p.length >= 4) verts.push([parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3])]);
			} else if (/^f\s+/.test(line)) {
				const tokens = line.split(/\s+/).slice(1);
				const idx = tokens
					.map((tok) => {
						const raw = parseInt(tok.split('/')[0], 10);
						return raw < 0 ? verts.length + raw : raw - 1;
					})
					.filter((n) => n >= 0 && n < verts.length);
				for (let k = 1; k + 1 < idx.length; k++) {
					const a = verts[idx[0]];
					const b = verts[idx[k]];
					const c = verts[idx[k + 1]];
					if (isFinitePt(a) && isFinitePt(b) && isFinitePt(c)) tris.push([a, b, c]);
				}
			}
		}
		return { verts: verts.filter(isFinitePt), tris };
	}

	function parseStl(buffer) {
		const tris = [];
		const view = new DataView(buffer);
		const triCount = buffer.byteLength >= 84 ? view.getUint32(80, true) : 0;
		const headText = new TextDecoder().decode(buffer.slice(0, Math.min(256, buffer.byteLength)));
		const looksAscii = /^\s*solid\b/i.test(headText) && /facet\s+normal/i.test(headText);
		const expectedSize = 84 + triCount * 50;
		const isBinary = !looksAscii && triCount > 0 && buffer.byteLength >= expectedSize && buffer.byteLength - expectedSize < 512;
		if (isBinary) {
			let off = 84;
			for (let i = 0; i < triCount; i++) {
				off += 12;
				const a = [view.getFloat32(off, true), view.getFloat32(off + 4, true), view.getFloat32(off + 8, true)];
				const b = [view.getFloat32(off + 12, true), view.getFloat32(off + 16, true), view.getFloat32(off + 20, true)];
				const c = [view.getFloat32(off + 24, true), view.getFloat32(off + 28, true), view.getFloat32(off + 32, true)];
				if (isFinitePt(a) && isFinitePt(b) && isFinitePt(c)) tris.push([a, b, c]);
				off += 38;
			}
			return { verts: [], tris };
		}
		const text = new TextDecoder().decode(buffer);
		const matches = text.match(/vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/gi) || [];
		const verts = matches.map((m) => {
			const p = m.trim().split(/\s+/);
			return [parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3])];
		});
		for (let i = 0; i + 2 < verts.length; i += 3) {
			if (isFinitePt(verts[i]) && isFinitePt(verts[i + 1]) && isFinitePt(verts[i + 2])) tris.push([verts[i], verts[i + 1], verts[i + 2]]);
		}
		return { verts: verts.filter(isFinitePt), tris };
	}

	function sampleTriangles(mesh, count) {
		const tris = mesh.tris;
		if (!tris.length) {
			if (!mesh.verts.length) return '';
			const pts = [];
			for (let i = 0; i < count; i++) pts.push(mesh.verts[i % mesh.verts.length]);
			return encodeCloud(pts);
		}
		const cdf = new Float64Array(tris.length);
		let total = 0;
		for (let i = 0; i < tris.length; i++) {
			const [a, b, c] = tris[i];
			const abx = b[0] - a[0];
			const aby = b[1] - a[1];
			const abz = b[2] - a[2];
			const acx = c[0] - a[0];
			const acy = c[1] - a[1];
			const acz = c[2] - a[2];
			const cx = aby * acz - abz * acy;
			const cy = abz * acx - abx * acz;
			const cz = abx * acy - aby * acx;
			const area = 0.5 * Math.hypot(cx, cy, cz);
			total += isFinite(area) ? area : 0;
			cdf[i] = total;
		}
		if (total <= 0) return '';
		const pts = [];
		for (let i = 0; i < count; i++) {
			const target = Math.random() * total;
			let lo = 0;
			let hi = cdf.length - 1;
			while (lo < hi) {
				const mid = (lo + hi) >> 1;
				if (cdf[mid] < target) lo = mid + 1;
				else hi = mid;
			}
			const [a, b, c] = tris[lo];
			const r1 = Math.sqrt(Math.random());
			const r2 = Math.random();
			const w0 = 1 - r1;
			const w1 = r1 * (1 - r2);
			const w2 = r1 * r2;
			pts.push([a[0] * w0 + b[0] * w1 + c[0] * w2, a[1] * w0 + b[1] * w1 + c[1] * w2, a[2] * w0 + b[2] * w1 + c[2] * w2]);
		}
		return encodeCloud(pts);
	}

	function fromMeshFile(file, opts) {
		opts = opts || {};
		const count = Math.max(500, opts.count || 10000);
		const isStl = /\.stl$/i.test(file.name || '');
		return (isStl ? file.arrayBuffer().then(parseStl) : file.text().then(parseObj)).then((mesh) => sampleTriangles(mesh, count));
	}

	function fromStrokes(strokes, opts) {
		opts = opts || {};
		const segs = [];
		strokes.forEach((stroke) => {
			for (let i = 1; i < stroke.length; i++) {
				const a = stroke[i - 1];
				const b = stroke[i];
				const len = Math.hypot(b.x - a.x, b.y - a.y);
				if (len > 1e-4) segs.push({ a, b, len });
			}
		});
		if (!segs.length) return '';
		const count = Math.max(400, opts.count || 8000);
		const symmetry = Math.max(1, Math.round(opts.symmetry || 1));
		const lathe = !!opts.lathe;
		const thick = opts.thickness !== undefined ? opts.thickness : 0.05;
		const cdf = new Float32Array(segs.length);
		let total = 0;
		for (let i = 0; i < segs.length; i++) {
			total += segs[i].len;
			cdf[i] = total;
		}
		const pts = [];
		const TAU = Math.PI * 2;
		for (let i = 0; i < count; i++) {
			const target = Math.random() * total;
			let lo = 0;
			let hi = cdf.length - 1;
			while (lo < hi) {
				const mid = (lo + hi) >> 1;
				if (cdf[mid] < target) lo = mid + 1;
				else hi = mid;
			}
			const seg = segs[lo];
			const u = Math.random();
			const sx = seg.a.x + (seg.b.x - seg.a.x) * u;
			const sy = seg.a.y + (seg.b.y - seg.a.y) * u;
			const jx = (Math.random() - 0.5) * thick;
			const jy = (Math.random() - 0.5) * thick;
			const jz = (Math.random() - 0.5) * thick;
			if (lathe) {
				const ang = Math.random() * TAU;
				const r = Math.abs(sx) + jx * 0.5;
				pts.push([r * Math.cos(ang), sy + jy, r * Math.sin(ang)]);
			} else if (symmetry === 2) {
				const sign = i & 1 ? -1 : 1;
				pts.push([sx * sign + jx, sy + jy, jz * 2.2]);
			} else if (symmetry > 2) {
				const ang = ((i % symmetry) * TAU) / symmetry;
				const c = Math.cos(ang);
				const s = Math.sin(ang);
				pts.push([sx * c - sy * s + jx, sx * s + sy * c + jy, jz * 2.2]);
			} else {
				pts.push([sx + jx, sy + jy, jz * 2.2]);
			}
		}
		return encodeCloud(pts, { preserveSpace: true });
	}

	return { encodeCloud, fromText, fromSvg, fromImage, fromMeshFile, fromStrokes };
}
if (typeof window !== 'undefined') window.createShapeImporters = createShapeImporters;
