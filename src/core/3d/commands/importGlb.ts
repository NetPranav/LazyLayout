import { Box3, DoubleSide, Matrix3, Mesh, MeshStandardMaterial, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Material3d, Mesh3d, Object3d } from "../../document/schema";
import { createId } from "../../ids";
import { getDocument } from "../../store/documentState";
import { documentCommands, isTransactionOpen } from "../../store/useDocumentStore";
import { useViewportStore } from "../../render/scene3d/viewportStore";
import { DEFAULT_PX_PER_METRE } from "../units";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_VERTICES = 100_000;
const MAX_NODES = 512;

function validateGlb(bytes: ArrayBuffer): void {
  if (bytes.byteLength > MAX_BYTES) throw new Error("Choose a GLB under 8 MiB.");
  const view = new DataView(bytes);
  if (view.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67 ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== view.byteLength ||
      view.getUint32(16, true) !== 0x4e4f534a || view.getUint32(12, true) > view.byteLength - 20) {
    throw new Error("Choose a valid glTF 2.0 binary (.glb) file.");
  }
  const json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes, 20, view.getUint32(12, true)))) as {
    buffers?: { uri?: string }[];
    accessors?: { count: number }[];
    images?: unknown[];
    textures?: unknown[];
    extensionsUsed?: unknown[];
    extensionsRequired?: unknown[];
    animations?: unknown[];
    skins?: unknown[];
    nodes?: { children?: number[] }[];
    meshes?: { primitives: { mode?: number; targets?: unknown[] }[] }[];
  };
  if (json.buffers?.length !== 1 || json.buffers[0]?.uri !== undefined) {
    throw new Error("The GLB must contain its geometry in one embedded buffer.");
  }
  if (json.accessors?.some(({ count }) => !Number.isInteger(count) || count < 0 || count > 300_000)) {
    throw new Error("The GLB accessor exceeds the supported mesh size.");
  }
  if (json.images?.length || json.textures?.length) {
    throw new Error("GLB textures aren't supported yet. Export the model with solid materials.");
  }
  if (json.extensionsUsed?.length || json.extensionsRequired?.length) {
    throw new Error("GLB extensions and compressed models aren't supported yet.");
  }
  if (json.animations?.length || json.skins?.length ||
      json.meshes?.some((mesh) => mesh.primitives.some((primitive) => primitive.targets?.length))) {
    throw new Error("Import a static GLB without animations, skinning or morph targets.");
  }
  if (json.meshes?.some((mesh) => mesh.primitives.some((primitive) => primitive.mode !== undefined && primitive.mode !== 4))) {
    throw new Error("Export the GLB with triangle meshes.");
  }
  const nodes = json.nodes ?? [];
  const visited = new Set<number>();
  const ancestors = new Set<number>();
  if (nodes.length > MAX_NODES) throw new Error("Choose a GLB with at most 512 nodes.");
  function visit(index: number, depth: number) {
    if (!Number.isInteger(index) || !nodes[index] || depth > 64 || ancestors.has(index)) {
      throw new Error("The GLB scene hierarchy is invalid or too deeply nested.");
    }
    if (visited.has(index)) return;
    ancestors.add(index);
    for (const child of nodes[index].children ?? []) visit(child, depth + 1);
    ancestors.delete(index);
    visited.add(index);
  }
  const children = new Set<number>();
  for (const node of nodes) {
    for (const child of node.children ?? []) {
      if (children.has(child)) throw new Error("The GLB contains a node with multiple parents.");
      children.add(child);
    }
  }
  nodes.forEach((_, index) => visit(index, 0));
}

interface ModelPart {
  mesh: Mesh3d;
  material: Material3d;
}

async function readModel(bytes: ArrayBuffer): Promise<{ parts: ModelPart[]; depth: number }> {
  validateGlb(bytes);
  const { scene } = await new GLTFLoader().parseAsync(bytes, "");
  scene.updateMatrixWorld(true);
  const parts: Mesh[] = [];
  let vertexCount = 0;
  let indexCount = 0;
  const bounds = new Box3();
  const point = new Vector3();
  try {
    scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const position = object.geometry.getAttribute("position");
      if (!position?.count || position.itemSize !== 3 || !(object.material instanceof MeshStandardMaterial)) {
        throw new Error("Each mesh needs positions and a standard solid material.");
      }
      const count = object.geometry.index?.count ?? position.count;
      vertexCount += position.count;
      indexCount += count;
      if (vertexCount > MAX_VERTICES || indexCount > 300_000) throw new Error("Choose a GLB with at most 100,000 vertices and 100,000 triangles.");
      if (count < 3 || count % 3) throw new Error("The GLB contains an incomplete triangle.");
      for (let i = 0; i < position.count; i++) {
        point.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(object.matrixWorld);
        if (![point.x, point.y, point.z].every(Number.isFinite)) throw new Error("The GLB contains invalid vertex positions.");
        bounds.expandByPoint(point);
      }
      parts.push(object);
    });
    const extent = bounds.getSize(new Vector3());
    const span = Math.max(extent.x, extent.y, extent.z);
    if (!parts.length || !Number.isFinite(span) || span <= 0) throw new Error("The GLB contains no usable mesh geometry.");
    const center = bounds.getCenter(new Vector3());
    return { parts: parts.map((part) => makePart(part, center, span)), depth: extent.z / span };
  } finally {
    const disposed = new Set<object>();
    scene.traverse((object: Object3D) => {
      if (!(object instanceof Mesh)) return;
      for (const resource of [object.geometry, ...[object.material].flat()]) {
        if (disposed.has(resource)) continue;
        disposed.add(resource);
        resource.dispose();
      }
    });
  }
}

function makePart(object: Mesh, center: Vector3, span: number): ModelPart {
  const geometry = object.geometry;
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const normalMatrix = new Matrix3().getNormalMatrix(object.matrixWorld);
  const point = new Vector3();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < position.count; i++) {
    point.set(position.getX(i), position.getY(i), position.getZ(i)).applyMatrix4(object.matrixWorld).sub(center).divideScalar(span);
    positions.push(point.x, point.y, point.z);
    if (normal) {
      point.set(normal.getX(i), normal.getY(i), normal.getZ(i)).applyNormalMatrix(normalMatrix);
      normals.push(point.x, point.y, point.z);
    }
    if (uv) uvs.push(uv.getX(i), uv.getY(i));
  }
  const indices = Array.from({ length: geometry.index?.count ?? position.count }, (_, index) => geometry.index?.getX(index) ?? index);
  if (indices.some((index) => !Number.isInteger(index) || index < 0 || index >= position.count) ||
      [positions, normals, uvs].some((values) => values.some((value) => !Number.isFinite(value)))) {
    throw new Error("The GLB contains invalid mesh attributes.");
  }
  if (object.matrixWorld.determinant() < 0) {
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  }

  const material = object.material as MeshStandardMaterial;
  const name = object.name.trim() || "Mesh";
  return {
    mesh: { id: createId("msh"), name, positions, indices, ...(normal ? { normals } : {}), ...(uv ? { uvs } : {}) },
    material: {
      id: createId("mat"),
      name: material.name || name,
      baseColor: "#" + material.color.getHexString(),
      metallic: material.metalness,
      roughness: material.roughness,
      emissive: "#" + material.emissive.getHexString(),
      ...(material.transparent ? { opacity: material.opacity } : {}),
      doubleSided: material.side === DoubleSide,
    },
  };
}

export async function importGlbIntoFrameSpace(sceneId: string, file: Pick<File, "name" | "size" | "arrayBuffer">): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error("Choose a GLB under 8 MiB.");
  const { parts, depth } = await readModel(await file.arrayBuffer());
  const doc = getDocument();
  const scene = doc.scenes?.[sceneId];
  const frame = scene?.backdropLayerId && doc.layers[scene.backdropLayerId];
  const sceneLayer = frame && frame.children.map((id) => doc.layers[id]).find((layer) => layer?.archetype === "scene3d" && layer.properties.scene === sceneId);
  const viewport = useViewportStore.getState();
  if (!sceneLayer || !frame || viewport.editingSceneId !== sceneId) throw new Error("Reopen the frame's 3D Space before importing.");
  if (frame.locked || sceneLayer.locked) throw new Error("Unlock the frame and its 3D Space to import.");
  const width = Number(sceneLayer.properties["frame.width"]) / DEFAULT_PX_PER_METRE;
  const height = Number(sceneLayer.properties["frame.height"]) / DEFAULT_PX_PER_METRE;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error("The 3D Space requires a fixed frame size.");
  const size = Math.min(width, height) / 4;
  const name = file.name.replace(/\.glb$/i, "").trim().slice(0, 100) || "GLB model";
  const root: Object3d = {
    id: createId("obj"), name, type: "empty",
    transform: { location: [width * 0.31, 0, size * depth / 2 + size / 8], rotationQuat: [0, 0, 0, 1], scale: [size, size, size] },
  };
  const single = parts.length === 1;
  const objects: Object3d[] = parts.map(({ mesh, material }) => ({
    ...(single ? root : {
      id: createId("obj"), name: mesh.name, parentId: root.id,
      transform: { location: [0, 0, 0], rotationQuat: [0, 0, 0, 1], scale: [1, 1, 1] },
    }),
    type: "mesh", dataId: mesh.id, materials: [material.id],
  }));
  if (!single) objects.unshift(root);

  if (isTransactionOpen()) throw new Error("Finish the current edit, then import the GLB again.");
  const transaction = documentCommands.begin("Import GLB model");
  try {
    documentCommands.mutate("Import GLB model", (draft) => {
      const target = draft.scenes?.[sceneId];
      if (!target) return;
      draft.meshes ??= {};
      draft.materials ??= {};
      draft.objects ??= {};
      for (const { mesh, material } of parts) {
        draft.meshes[mesh.id] = mesh;
        draft.materials[material.id] = material;
      }
      for (const object of objects) {
        draft.objects[object.id] = object;
        target.objects.push(object.id);
      }
    });
    transaction.commit();
  } catch (error) {
    transaction.cancel();
    throw error;
  }
  if (!getDocument().objects?.[root.id]) throw new Error("The 3D Space is read-only.");
  viewport.setSelection({ active: root.id, selected: [root.id] });
  return root.id;
}
