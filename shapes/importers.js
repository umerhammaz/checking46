// Studio-only universal shape importers: compile Typography, SVGs, Images/Depth-Maps,
// 3D .obj/.stl Meshes, and Freehand/Lathe Strokes into compact verified binary payloads.
function createShapeImporters() {
	const B64U = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
	const CLOUD_Q = 1023;
	const CLOUD_HALF = 1.5;
	const TARGET_RADIUS = 1.12;
	const LUMA_R = 0.299;
	const LUMA_G = 0.587;
	const LUMA_B = 0.114;
	const RASTER_MAX = 320;
	const TEXT_MAX_W = 320;
	const TEXT_MAX_H = 240;
	const IMAGE_MASK_MAX = 160;
	const EDGE_MASK_MAX = 224;
	const EDGE_THRESHOLD = 42;
	const RLE5_LEVELS = 31;
	const RLE5_REP_BASE = 0x20;
	const RLE5_REP_MAX = 97;
	const RLE5_ZERO_BASE = 0x80;
	const RLE5_ZERO_MAX = 128;
	const RDP_EPS = 0.003;
	const MAX_STROKE_COUNT = 512;
	const MAX_STROKE_PTS = 8192;
	const MESH_MAX_INLINE_TRIS = 1800;
	const MESH_MAX_VERTS = 4096;
	const MAX_CLOUD_PTS = 30000;

	function clamp(v, lo, hi) {
		return v < lo ? lo : v > hi ? hi : v;
	}

	function encodeB64u(bytes) {
		const len = bytes.length;
		const out = [];
		for (let i = 0; i < len; i += 3) {
			const b0 = bytes[i];
			const b1 = i + 1 < len ? bytes[i + 1] : 0;
			const b2 = i + 2 < len ? bytes[i + 2] : 0;
			let chunk = B64U[b0 >> 2] + B64U[((b0 & 3) << 4) | (b1 >> 4)];
			if (i + 1 < len) chunk += B64U[((b1 & 15) << 2) | (b2 >> 6)];
			if (i + 2 < len) chunk += B64U[b2 & 63];
			out.push(chunk);
		}
		return out.join('');
	}

	function fnv16(bytes, start) {
		let h = 0x811c9dc5;
		for (let i = start; i < bytes.length; i++) {
			h = Math.imul(h ^ bytes[i], 0x01000193);
		}
		return ((h >>> 16) ^ h) & 0xffff;
	}

	function sealPayload(prefix, body) {
		const bytes = new Uint8Array(body.length + 2);
		bytes.set(body, 2);
		const chk = fnv16(bytes, 2);
		bytes[0] = chk & 255;
		bytes[1] = chk >> 8;
		return prefix + encodeB64u(bytes);
	}

	function writeVarint(buf, v) {
		let u = v >>> 0;
		while (u >= 0x80) {
			buf.push((u & 0x7f) | 0x80);
			u >>>= 7;
		}
		buf.push(u);
	}

	function zzEnc(n) {
		return ((n << 1) ^ (n >> 31)) >>> 0;
	}

	function split3(v) {
		v &= 0x3ff;
		v = (v | (v << 16)) & 0x030000ff;
		v = (v | (v << 8)) & 0x0300f00f;
		v = (v | (v << 4)) & 0x030c30c3;
		return (v | (v << 2)) & 0x09249249;
	}

	function morton3(x, y, z) {
		return split3(x) | (split3(y) << 1) | (split3(z) << 2);
	}

	function writeBbox(buf, box) {
		for (let k = 0; k < 6; k++) {
			writeVarint(buf, zzEnc(Math.round(clamp(box[k], -CLOUD_HALF, CLOUD_HALF) * 1000)));
		}
	}

	function computeNormalizedBox(points, preserve) {
		let minX = Infinity, maxX = -Infinity;
		let minY = Infinity, maxY = -Infinity;
		let minZ = Infinity, maxZ = -Infinity;
		for (let i = 0; i < points.length; i++) {
			const pt = points[i];
			if (pt[0] < minX) minX = pt[0];
			if (pt[0] > maxX) maxX = pt[0];
			if (pt[1] < minY) minY = pt[1];
			if (pt[1] > maxY) maxY = pt[1];
			if (pt[2] < minZ) minZ = pt[2];
			if (pt[2] > maxZ) maxZ = pt[2];
		}
		const cx = preserve ? 0 : (minX + maxX) * 0.5;
		const cy = preserve ? 0 : (minY + maxY) * 0.5;
		const cz = preserve ? 0 : (minZ + maxZ) * 0.5;
		const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-5);
		const scale = preserve ? 1 : (TARGET_RADIUS * 2) / span;
		const box = [
			clamp((minX - cx) * scale, -CLOUD_HALF, CLOUD_HALF),
			clamp((maxX - cx) * scale, -CLOUD_HALF, CLOUD_HALF),
			clamp((minY - cy) * scale, -CLOUD_HALF, CLOUD_HALF),
			clamp((maxY - cy) * scale, -CLOUD_HALF, CLOUD_HALF),
			clamp((minZ - cz) * scale, -CLOUD_HALF, CLOUD_HALF),
			clamp((maxZ - cz) * scale, -CLOUD_HALF, CLOUD_HALF),
		];
		return { cx, cy, cz, scale, box };
	}

	function encodeCloud(points, opts) {
		if (!points || !points.length) return '';
		const preserve = !!(opts && opts.preserveSpace);
		const limit = Math.min(MAX_CLOUD_PTS, points.length);
		const norm = computeNormalizedBox(points, preserve);
		const box = norm.box;
		const spanX = box[1] - box[0];
		const spanY = box[3] - box[2];
		const spanZ = box[5] - box[4];
		const codes = new Uint32Array(limit);
		for (let i = 0; i < limit; i++) {
			const pt = points[i];
			const x = clamp((pt[0] - norm.cx) * norm.scale, box[0], box[1]);
			const y = clamp((pt[1] - norm.cy) * norm.scale, box[2], box[3]);
			const z = clamp((pt[2] - norm.cz) * norm.scale, box[4], box[5]);
			const ix = spanX > 1e-6 ? Math.round(((x - box[0]) / spanX) * CLOUD_Q) : 0;
			const iy = spanY > 1e-6 ? Math.round(((y - box[2]) / spanY) * CLOUD_Q) : 0;
			const iz = spanZ > 1e-6 ? Math.round(((z - box[4]) / spanZ) * CLOUD_Q) : 0;
			codes[i] = morton3(ix, iy, iz);
		}
		codes.sort();
		const buf = [1];
		writeBbox(buf, box);
		writeVarint(buf, limit);
		let prev = 0;
		for (let i = 0; i < limit; i++) {
			writeVarint(buf, codes[i] - prev);
			prev = codes[i];
		}
		return sealPayload('p1:', buf);
	}

	function encodeMaskGrid(grid, w, h, kind, depth, curve) {
		let minX = w, maxX = -1, minY = h, maxY = -1;
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = 0; x < w; x++) {
				if (grid[row + x] > 0) {
					if (x < minX) minX = x;
					if (x > maxX) maxX = x;
					if (y < minY) minY = y;
					if (y > maxY) maxY = y;
				}
			}
		}
		if (maxX < minX) return '';
		const cw = maxX - minX + 1;
		const ch = maxY - minY + 1;
		const total = cw * ch;
		const cropped = new Uint8Array(total);
		for (let y = 0; y < ch; y++) {
			const srcOff = (minY + y) * w + minX;
			const dstOff = y * cw;
			for (let x = 0; x < cw; x++) cropped[dstOff + x] = grid[srcOff + x];
		}
		const startBit = kind === 0 && cropped[0] > 0 ? 1 : 0;
		const buf = [(kind & 3) | (startBit << 2)];
		writeVarint(buf, cw);
		writeVarint(buf, ch);
		writeVarint(buf, zzEnc(Math.round(clamp(depth || 0, 0, 2) * 1000)));
		writeVarint(buf, zzEnc(Math.round(clamp(curve || 0, -2, 2) * 1000)));

		if (kind === 0) {
			let cur = startBit;
			let run = 0;
			for (let i = 0; i < total; i++) {
				const bit = cropped[i] > 0 ? 1 : 0;
				if (bit === cur) {
					run++;
				} else {
					writeVarint(buf, run);
					cur = bit;
					run = 1;
				}
			}
			if (run > 0) writeVarint(buf, run);
		} else {
			let i = 0;
			while (i < total) {
				const v = cropped[i];
				if (v === 0) {
					let run = 1;
					while (i + run < total && cropped[i + run] === 0 && run < RLE5_ZERO_MAX) run++;
					buf.push(RLE5_ZERO_BASE + (run - 1));
					i += run;
				} else {
					const q = clamp(v, 1, RLE5_LEVELS);
					let run = 1;
					while (i + run < total && cropped[i + run] === v) run++;
					buf.push(q);
					let rem = run - 1;
					while (rem >= 2) {
						const chunk = Math.min(rem, RLE5_REP_MAX);
						buf.push(RLE5_REP_BASE + (chunk - 2));
						rem -= chunk;
					}
					if (rem === 1) buf.push(q);
					i += run;
				}
			}
		}
		return sealPayload('m1:', buf);
	}

	function encodeCanvasMask(canvas, opts) {
		opts = opts || {};
		const w = canvas.width;
		const h = canvas.height;
		const mode = opts.mode || 'fill';
		const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
		const lumAt = (x, y) => {
			if (x < 0 || y < 0 || x >= w || y >= h) return 0;
			const k = (y * w + x) * 4;
			if (opts.useAlpha) return data[k + 3];
			const a = data[k + 3] / 255;
			return (LUMA_R * data[k] + LUMA_G * data[k + 1] + LUMA_B * data[k + 2]) * a;
		};
		const grid = new Uint8Array(w * h);
		for (let y = 0; y < h; y++) {
			const row = y * w;
			for (let x = 0; x < w; x++) {
				const l = lumAt(x, y);
				if (mode === 'outline') {
					const gx = lumAt(x + 1, y) - lumAt(x - 1, y);
					const gy = lumAt(x, y + 1) - lumAt(x, y - 1);
					if (Math.hypot(gx, gy) > EDGE_THRESHOLD) grid[row + x] = 1;
				} else if (l > 30) {
					grid[row + x] = 1;
				}
			}
		}
		const cloud = encodeMaskGrid(grid, w, h, 0, opts.depth !== undefined ? opts.depth : 0.16, opts.curve || 0);
		return cloud ? { shape: 'mask', cloud } : null;
	}

	function fromText(text, opts) {
		opts = opts || {};
		const lines = String(text || 'MONO')
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean);
		if (!lines.length) return null;
		const weight = opts.weight || '700';
		const font = opts.font || 'system-ui, sans-serif';
		const tracking = opts.tracking || 0;
		const size = 96;
		const lineH = size * (opts.lineHeight || 1.15);
		const pad = 16;
		const c = document.createElement('canvas');
		const ctx = c.getContext('2d');
		ctx.font = weight + ' ' + size + 'px ' + font;
		if ('letterSpacing' in ctx) ctx.letterSpacing = tracking * 0.4 + 'em';
		const trackPad = Math.max(0, tracking) * size * 0.35;
		const maxW = Math.max(...lines.map((line) => ctx.measureText(line).width + trackPad * line.length), size);
		c.width = Math.min(TEXT_MAX_W, Math.ceil(maxW + pad * 2));
		c.height = Math.min(TEXT_MAX_H, Math.ceil(lines.length * lineH + pad * 2));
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
		return encodeCanvasMask(c, {
			depth: opts.depth !== undefined ? opts.depth : 0.22,
			curve: opts.curve || 0,
			mode: 'fill',
		});
	}

	function sanitizeSvg(markup) {
		const doc = new DOMParser().parseFromString(String(markup || ''), 'image/svg+xml');
		const svg = doc.querySelector('svg');
		if (!svg) return null;
		doc.querySelectorAll('script, foreignObject, iframe, embed, object, animate, set').forEach((n) => n.remove());
		const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
		const vbW = vb.length === 4 && vb[2] > 0 ? vb[2] : 0;
		const vbH = vb.length === 4 && vb[3] > 0 ? vb[3] : 0;
		svg.querySelectorAll('*').forEach((node) => {
			Array.from(node.attributes).forEach((attr) => {
				if (/^on/i.test(attr.name)) {
					node.removeAttribute(attr.name);
				} else if (/^(?:xlink:)?href$/i.test(attr.name) && /^\s*(?:javascript|data):/i.test(attr.value)) {
					node.removeAttribute(attr.name);
				}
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
		if (!clean) return Promise.resolve(null);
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
				resolve(
					encodeCanvasMask(c, {
						depth: opts.depth !== undefined ? opts.depth : 0.18,
						mode: opts.mode || 'fill',
						useAlpha: true,
					})
				);
			};
			img.onerror = () => {
				URL.revokeObjectURL(url);
				resolve(null);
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
			if (!img) return null;
			const mode = opts.mode || 'stipple';
			const maxSide = mode === 'edges' ? EDGE_MASK_MAX : IMAGE_MASK_MAX;
			const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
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
			const depth = opts.depth !== undefined ? opts.depth : 0.45;
			const thresh = opts.threshold !== undefined ? opts.threshold : 0.12;
			const grid = new Uint8Array(w * h);
			let kind = 1;
			if (mode === 'edges') {
				kind = 3;
				const edgeThresh = Math.max(0.08, thresh);
				for (let y = 1; y < h - 1; y++) {
					const row = y * w;
					for (let x = 1; x < w - 1; x++) {
						const gx = lum[row + x + 1] - lum[row + x - 1];
						const gy = lum[row + w + x] - lum[row - w + x];
						const mag = Math.hypot(gx, gy);
						if (mag > edgeThresh) grid[row + x] = Math.max(1, Math.min(RLE5_LEVELS, Math.round(clamp(mag, 0, 1) * RLE5_LEVELS)));
					}
				}
			} else {
				kind = mode === 'relief' ? 2 : 1;
				for (let k = 0; k < w * h; k++) {
					const l = lum[k];
					if (kind === 2 ? l >= thresh : l > thresh) {
						grid[k] = Math.max(1, Math.min(RLE5_LEVELS, Math.round(clamp(l, 0, 1) * RLE5_LEVELS)));
					}
				}
			}
			const cloud = encodeMaskGrid(grid, w, h, kind, depth, 0);
			return cloud ? { shape: 'mask', cloud } : null;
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

	function encodeMesh(tris) {
		const allPts = [];
		for (let i = 0; i < tris.length; i++) {
			allPts.push(tris[i][0], tris[i][1], tris[i][2]);
		}
		const norm = computeNormalizedBox(allPts, false);
		const box = norm.box;
		const spanX = box[1] - box[0];
		const spanY = box[3] - box[2];
		const spanZ = box[5] - box[4];
		const quantCode = (pt) => {
			const x = clamp((pt[0] - norm.cx) * norm.scale, box[0], box[1]);
			const y = clamp((pt[1] - norm.cy) * norm.scale, box[2], box[3]);
			const z = clamp((pt[2] - norm.cz) * norm.scale, box[4], box[5]);
			const ix = spanX > 1e-6 ? Math.round(((x - box[0]) / spanX) * CLOUD_Q) : 0;
			const iy = spanY > 1e-6 ? Math.round(((y - box[2]) / spanY) * CLOUD_Q) : 0;
			const iz = spanZ > 1e-6 ? Math.round(((z - box[4]) / spanZ) * CLOUD_Q) : 0;
			return morton3(ix, iy, iz);
		};
		const codeSet = new Set();
		const triCodes = [];
		for (let i = 0; i < tris.length; i++) {
			const ca = quantCode(tris[i][0]);
			const cb = quantCode(tris[i][1]);
			const cc = quantCode(tris[i][2]);
			if (ca === cb || cb === cc || cc === ca) continue;
			codeSet.add(ca);
			codeSet.add(cb);
			codeSet.add(cc);
			triCodes.push([ca, cb, cc]);
		}
		if (!triCodes.length || codeSet.size < 3 || codeSet.size > MESH_MAX_VERTS) return '';
		const sortedCodes = Array.from(codeSet).sort((a, b) => a - b);
		const idxMap = new Map();
		for (let i = 0; i < sortedCodes.length; i++) idxMap.set(sortedCodes[i], i);

		const buf = [];
		writeBbox(buf, box);
		writeVarint(buf, sortedCodes.length);
		writeVarint(buf, triCodes.length);
		let prevCode = 0;
		for (let i = 0; i < sortedCodes.length; i++) {
			writeVarint(buf, sortedCodes[i] - prevCode);
			prevCode = sortedCodes[i];
		}
		let prevA = 0;
		for (let i = 0; i < triCodes.length; i++) {
			const a = idxMap.get(triCodes[i][0]);
			const b = idxMap.get(triCodes[i][1]);
			const c = idxMap.get(triCodes[i][2]);
			writeVarint(buf, zzEnc(a - prevA));
			writeVarint(buf, zzEnc(b - a));
			writeVarint(buf, zzEnc(c - b));
			prevA = a;
		}
		return sealPayload('g1:', buf);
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
		return (isStl ? file.arrayBuffer().then(parseStl) : file.text().then(parseObj)).then((mesh) => {
			if (mesh.tris.length > 0 && mesh.tris.length <= MESH_MAX_INLINE_TRIS) {
				const compact = encodeMesh(mesh.tris);
				if (compact) return { shape: 'mesh', cloud: compact };
			}
			const cloud = sampleTriangles(mesh, count);
			return cloud ? { shape: 'cloud', cloud } : null;
		});
	}

	function simplifyStroke(pts, eps) {
		if (pts.length <= 2) return pts.slice();
		const keep = new Uint8Array(pts.length);
		keep[0] = 1;
		keep[pts.length - 1] = 1;
		const stack = [[0, pts.length - 1]];
		while (stack.length) {
			const [s, e] = stack.pop();
			const a = pts[s];
			const b = pts[e];
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const len2 = dx * dx + dy * dy;
			let maxD = 0;
			let split = -1;
			for (let i = s + 1; i < e; i++) {
				const p = pts[i];
				let dist;
				if (len2 < 1e-8) {
					dist = Math.hypot(p.x - a.x, p.y - a.y);
				} else {
					const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
					dist = Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
				}
				if (dist > maxD) {
					maxD = dist;
					split = i;
				}
			}
			if (maxD > eps && split > 0) {
				keep[split] = 1;
				stack.push([s, split], [split, e]);
			}
		}
		const out = [];
		for (let i = 0; i < pts.length; i++) {
			if (keep[i]) out.push(pts[i]);
		}
		return out;
	}

	function fromStrokes(strokes, opts) {
		opts = opts || {};
		const clean = [];
		let totalPts = 0;
		for (let i = 0; i < strokes.length && clean.length < MAX_STROKE_COUNT; i++) {
			const simp = simplifyStroke(strokes[i], RDP_EPS);
			if (simp.length < 2) continue;
			const room = MAX_STROKE_PTS - totalPts;
			if (room < 2) break;
			const trimmed = simp.length > room ? simp.slice(0, room) : simp;
			clean.push(trimmed);
			totalPts += trimmed.length;
		}
		if (!clean.length) return null;
		const sym = clamp(Math.round(opts.symmetry || 1), 1, 16);
		const lathe = opts.lathe ? 1 : 0;
		const thick = clamp(opts.thickness !== undefined ? opts.thickness : 0.05, 0.005, 0.5);
		const buf = [(sym << 1) | lathe];
		writeVarint(buf, Math.round(thick * 1000));
		writeVarint(buf, clean.length);
		for (let i = 0; i < clean.length; i++) {
			const st = clean[i];
			writeVarint(buf, st.length);
			let px = 0;
			let py = 0;
			for (let k = 0; k < st.length; k++) {
				const qx = Math.round(clamp(st[k].x, -2, 2) * 1000);
				const qy = Math.round(clamp(st[k].y, -2, 2) * 1000);
				writeVarint(buf, zzEnc(k === 0 ? qx : qx - px));
				writeVarint(buf, zzEnc(k === 0 ? qy : qy - py));
				px = qx;
				py = qy;
			}
		}
		return { shape: 'strokes', cloud: sealPayload('s1:', buf) };
	}

	return { encodeCloud, fromText, fromSvg, fromImage, fromMeshFile, fromStrokes };
}
if (typeof window !== 'undefined') window.createShapeImporters = createShapeImporters;