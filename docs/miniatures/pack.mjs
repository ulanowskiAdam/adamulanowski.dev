import { MeshoptEncoder } from 'meshoptimizer';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const sharp = createRequire(import.meta.url)(process.env.SHARP_PATH || 'sharp');
const dir = path.join(import.meta.dirname, 'renders', 'web');
fs.mkdirSync(dir, { recursive: true });
await MeshoptEncoder.ready;
for (const name of process.argv.slice(2)) {
  const src = path.join(import.meta.dirname, 'renders', name);
  if (!['cafe', 'salon', 'workshop', 'street'].includes(name)) throw new Error('Unknown miniature');
  const target = path.join(dir, name + '-v1');
  if (fs.existsSync(src + '.png'))
    for (const size of [560, 1120]) {
      const image = await sharp(src + '.png')
        .resize(size)
        .webp({ quality: 80, effort: 5 })
        .toFile(target + '-' + size + '.webp');
      console.log(name, size, image.size);
    }
  if (!fs.existsSync(src + '.json')) throw new Error('Export this scene from Blender first');
  const [verts, faces, extras] = JSON.parse(fs.readFileSync(src + '.json'));
  const triangles = Uint32Array.from(faces);
  const [remap, count] = MeshoptEncoder.reorderMesh(triangles, true, true);
  const b = Buffer.alloc(count * 16),
    min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  const unit = name === 'street' ? 512 : 2048;
  verts.forEach((v, i) => {
    const dest = remap[i] * 16;
    if (dest >= b.length) return;
    for (let k = 0; k < 3; k++) {
      const n = Math.round(v[k] * unit);
      min[k] = Math.min(min[k], n);
      max[k] = Math.max(max[k], n);
      b.writeInt16LE(n, dest + 2 * k);
      b.writeUInt8(Math.round(v[k + 3] * 255), dest + 12 + k);
    }
    b[dest + 8] = Math.round(v[6] * 255);
    b[dest + 9] = Math.round(v[7] * 255);
    b[dest + 15] = 255;
  });
  const indices = count < 65535 ? Uint16Array.from(triangles) : triangles;
  const size = indices.BYTES_PER_ELEMENT;
  const aligned = (len) => (len + 3) & ~3;
  const v = MeshoptEncoder.encodeGltfBuffer(b, count, 16, 'ATTRIBUTES', 0);
  const ix = MeshoptEncoder.encodeGltfBuffer(
    new Uint8Array(indices.buffer),
    indices.length,
    size,
    'TRIANGLES',
    0,
  );
  const binary = Buffer.alloc(aligned(v.length) + aligned(ix.length));
  binary.set(v);
  binary.set(ix, aligned(v.length));
  const view = (raw, offset, stride, source, start, mode) => ({
    buffer: 1,
    byteOffset: offset,
    byteLength: raw.byteLength,
    ...(offset ? { target: 34963 } : { target: 34962, byteStride: stride }),
    extensions: {
      EXT_meshopt_compression: {
        buffer: 0,
        byteOffset: start,
        byteLength: source.length,
        byteStride: stride,
        count: raw.byteLength / stride,
        mode,
      },
    },
  });
  const extensions = ['KHR_mesh_quantization', 'KHR_materials_unlit', 'EXT_meshopt_compression'];
  const gltf = {
    asset: { version: '2.0', generator: 'Adam Ulanowski / Blender miniatures' },
    extensionsUsed: extensions,
    extensionsRequired: extensions,
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0, scale: [1 / unit, 1 / unit, 1 / unit], extras }],
    meshes: [
      {
        primitives: [
          { attributes: { POSITION: 0, COLOR_0: 1, _LIGHT: 3 }, indices: 2, material: 0 },
        ],
      },
    ],
    materials: [
      { extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { metallicFactor: 0 } },
    ],
    buffers: [
      { byteLength: binary.length },
      {
        byteLength: b.length + indices.byteLength,
        extensions: { EXT_meshopt_compression: { fallback: true } },
      },
    ],
    bufferViews: [
      view(b, 0, 16, v, 0, 'ATTRIBUTES'),
      view(indices, b.length, size, ix, aligned(v.length), 'TRIANGLES'),
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5122, count, type: 'VEC3', min, max },
      { bufferView: 0, byteOffset: 12, componentType: 5121, count, type: 'VEC4', normalized: true },
      {
        bufferView: 1,
        componentType: size === 2 ? 5123 : 5125,
        count: indices.length,
        type: 'SCALAR',
      },
      { bufferView: 0, byteOffset: 8, componentType: 5121, count, type: 'VEC4', normalized: true },
    ],
  };
  const doc = Buffer.from(JSON.stringify(gltf));
  const header = Buffer.alloc(20 + aligned(doc.length) + 8, 32);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + binary.length, 8);
  header.writeUInt32LE(aligned(doc.length), 12);
  header.write('JSON', 16);
  header.set(doc, 20);
  header.writeUInt32LE(binary.length, header.length - 8);
  header.writeUInt32LE(0x004e4942, header.length - 4);
  fs.writeFileSync(target + '.glb', Buffer.concat([header, binary]));
  console.log(
    name,
    count,
    'vertices',
    indices.length / 3,
    'triangles',
    header.length + binary.length,
    'bytes',
  );
}
