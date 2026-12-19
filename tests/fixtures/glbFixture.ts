/** A binary cube with a non-origin node transform and optional extra instances. */
export function makeGlbFixture(extra: Record<string, unknown> = {}): ArrayBuffer {
  const positions = [
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1,
    -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  ];
  const indices = [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  const positionBytes = positions.length * 4;
  const indexBytes = indices.length * 2;
  const json = JSON.stringify({
    asset: { version: "2.0" },
    buffers: [{ byteLength: positionBytes + indexBytes }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positionBytes, target: 34962 },
      { buffer: 0, byteOffset: positionBytes, byteLength: indexBytes, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0.5, 1], metallicFactor: 0, roughnessFactor: 0.7 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    nodes: [{ mesh: 0, translation: [10, 0, 5] }],
    scenes: [{ nodes: [0] }],
    scene: 0,
    ...extra,
  });
  const padded = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4));
  const buffer = new ArrayBuffer(28 + padded.byteLength + positionBytes + indexBytes);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, buffer.byteLength, true);
  view.setUint32(12, padded.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buffer, 20, padded.byteLength).set(padded);
  const chunk = 20 + padded.byteLength;
  view.setUint32(chunk, positionBytes + indexBytes, true);
  view.setUint32(chunk + 4, 0x004e4942, true);
  positions.forEach((value, i) => view.setFloat32(chunk + 8 + i * 4, value, true));
  indices.forEach((value, i) => view.setUint16(chunk + 8 + positionBytes + i * 2, value, true));
  return buffer;
}
