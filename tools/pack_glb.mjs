// Packs the shapes inside the game's models, so they download in a third of the size. Run last, after the Blender scripts and slim_glb.py: node tools/pack_glb.mjs [file.glb ...]
// Numbers keep 14 bits (a tenth of a millimetre on a gun, a millimetre on a tree). The loader gets plain numbers back.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder as E } from 'meshoptimizer/encoder';
await E.ready;
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, KIND = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
function pack(path) {
  const b = readFileSync(path), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()), bin = b.subarray(28 + n); if (j.extensionsUsed?.includes('EXT_meshopt_compression')) return console.log(`${path}: packed already`);
  const read = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], w = SIZE[a.componentType], c = N[a.type], step = v.byteStride ?? w * c, at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new KIND[a.componentType](a.count * c), src = new DataView(bin.buffer, bin.byteOffset); for (let k = 0; k < a.count; k++) for (let e = 0; e < c; e++) { const o = at + k * step + e * w; out[k * c + e] = w === 1 ? (a.componentType === 5120 ? src.getInt8(o) : src.getUint8(o)) : w === 2 ? (a.componentType === 5122 ? src.getInt16(o, true) : src.getUint16(o, true)) : a.componentType === 5126 ? src.getFloat32(o, true) : src.getUint32(o, true); } return out; };
  const chunks = [], views = [], put = (d, more) => { const at = chunks.reduce((s, c) => s + c.length, 0); chunks.push(Buffer.from(d.buffer, d.byteOffset, d.byteLength), Buffer.alloc(-d.byteLength & 3)); views.push(more(at, d.byteLength)); return views.length - 1; }; let bare = 0;
  const plain = (d) => put(d, (at, len) => ({ buffer: 0, byteOffset: at, byteLength: len }));
  const tight = (d, count, stride, mode, filter = 'NONE') => put(d, (at, len) => { const v = { buffer: 1, byteOffset: bare, byteLength: count * stride, ...(mode === 'ATTRIBUTES' ? { byteStride: stride } : {}), extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: at, byteLength: len, byteStride: stride, count, mode, filter } } }; bare += (count * stride + 3) & ~3; return v; });
  const data = new Map(), seen = new Set(), moved = new Map(); // accessor -> numbers, and the new order of its corners
  for (const m of j.meshes ?? []) for (const p of m.primitives) {
    const all = [...Object.values(p.attributes), ...(p.targets ?? []).flatMap((t) => Object.values(t))], idx = Uint32Array.from(read(p.indices)), key = all.join(), free = all.every((i) => !seen.has(i) && !j.accessors[i].sparse) && !seen.has(p.indices);
    if (free) { const [remap, unique] = E.reorderMesh(idx, true, true); for (const i of all) { const a = j.accessors[i], c = N[a.type], from = read(i), to = new KIND[a.componentType](unique * c); for (let k = 0; k < a.count; k++) if (remap[k] !== 0xffffffff) for (let e = 0; e < c; e++) to[remap[k] * c + e] = from[k * c + e]; data.set(i, to); a.count = unique; } } else if (!moved.has(key)) for (const i of all) if (!j.accessors[i].sparse && !data.has(i)) data.set(i, read(i));
    if (!data.has(p.indices)) data.set(p.indices, free ? idx : Uint32Array.from(read(p.indices))); moved.set(key, 1); for (const i of [...all, p.indices]) seen.add(i);
  }
  const index = new Set((j.meshes ?? []).flatMap((m) => m.primitives.map((p) => p.indices)));
  j.accessors.forEach((a, i) => {
    if (a.sparse) { const s = a.sparse; for (const part of [s.indices, s.values]) { const v = j.bufferViews[part.bufferView]; part.bufferView = plain(Uint8Array.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))); } if (a.bufferView !== undefined) a.bufferView = plain(new Uint8Array(read(i).buffer)); delete a.byteOffset; return; }
    const d = data.get(i); if (a.bufferView === undefined) return; delete a.byteOffset;
    if (!d) { a.bufferView = plain(new Uint8Array(read(i).buffer)); return; } // bone matrices
    if (index.has(i)) { const wide = d.some((x) => x > 65534), out = wide ? new Uint32Array(d) : new Uint16Array(d); a.componentType = wide ? 5125 : 5123; a.bufferView = tight(E.encodeGltfBuffer(new Uint8Array(out.buffer), d.length, wide ? 4 : 2, 'TRIANGLES'), d.length, wide ? 4 : 2, 'TRIANGLES'); return; }
    const c = N[a.type], w = SIZE[a.componentType] * c;
    if (a.componentType === 5126) { const enc = E.encodeFilterExp(d, a.count, w, a.type === 'VEC3' && a.min ? 14 : 11); a.bufferView = tight(E.encodeGltfBuffer(enc, a.count, w, 'ATTRIBUTES'), a.count, w, 'ATTRIBUTES', 'EXPONENTIAL'); return; }
    if (w % 4 === 0) { a.bufferView = tight(E.encodeGltfBuffer(new Uint8Array(d.buffer), a.count, w, 'ATTRIBUTES'), a.count, w, 'ATTRIBUTES'); return; }
    const wide = new Uint8Array(a.count * ((w + 3) & ~3)), raw = new Uint8Array(d.buffer), s = (w + 3) & ~3; for (let k = 0; k < a.count; k++) wide.set(raw.subarray(k * w, k * w + w), k * s); a.bufferView = tight(E.encodeGltfBuffer(wide, a.count, s, 'ATTRIBUTES'), a.count, s, 'ATTRIBUTES');
  });
  for (const im of j.images ?? []) { const v = j.bufferViews[im.bufferView]; im.bufferView = plain(Uint8Array.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))); }
  const blob = Buffer.concat(chunks); j.bufferViews = views; j.buffers = [{ byteLength: blob.length }, { byteLength: Math.max(4, bare), extensions: { EXT_meshopt_compression: { fallback: true } } }]; j.extensionsUsed = [...new Set([...(j.extensionsUsed ?? []), 'EXT_meshopt_compression'])]; j.extensionsRequired = [...new Set([...(j.extensionsRequired ?? []), 'EXT_meshopt_compression'])];
  let s = Buffer.from(JSON.stringify(j)); s = Buffer.concat([s, Buffer.alloc(-s.length & 3, 32)]); const h = Buffer.alloc(20), k = Buffer.alloc(8); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + s.length + blob.length, 8); h.writeUInt32LE(s.length, 12); h.writeUInt32LE(0x4e4f534a, 16); k.writeUInt32LE(blob.length, 0); k.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([h, s, k, blob]); writeFileSync(path, out); console.log(`${path}: ${(b.length / 1e6).toFixed(2)} -> ${(out.length / 1e6).toFixed(2)} MB`);
}
const files = process.argv.slice(2).length ? process.argv.slice(2) : ['guns', 'people', 'props', 'trees'].flatMap((d) => readdirSync(`assets/${d}`).filter((f) => f.endsWith('.glb')).map((f) => `assets/${d}/${f}`));
for (const f of files) if (statSync(f).size) pack(f);
