import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { makeGlbFixture } from "../../../../../tests/fixtures/glbFixture";
import { importGlbIntoFrameSpace } from "../importGlb";
import { enableFrame3d } from "../sceneInsert";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import { getDocument, setDocument } from "../../../store/documentState";
import { historyCommands } from "../../../store/useDocumentStore";
import { useViewportStore } from "../../../render/scene3d/viewportStore";
import { buildScene } from "../../../render/scene3d/buildScene";

function file(bytes: ArrayBuffer) {
  return { name: "Example.glb", size: bytes.byteLength, arrayBuffer: async () => bytes };
}

describe("GLB import in a frame's 3D Space", () => {
  beforeEach(() => {
    useViewportStore.getState().reset();
    setDocument(createDocumentFromLayers([createLayer({
      id: "frame", archetype: "container", properties: { "frame.width": 800, "frame.height": 600 },
    })]));
  });
  afterEach(() => useViewportStore.getState().reset());

  it("fits a multi-part model above the frame, preserves materials and undo removes all added blocks", async () => {
    const { sceneId } = enableFrame3d("frame")!;
    const before = getDocument();
    const rootId = await importGlbIntoFrameSpace(sceneId, file(makeGlbFixture({
      nodes: [{ mesh: 0, translation: [10, 0, 5] }, { mesh: 0, translation: [12, 1, 5] }],
      scenes: [{ nodes: [0, 1] }],
    })));
    const doc = getDocument();
    const root = doc.objects![rootId];
    assert.equal(root.type, "empty");
    assert.equal(root.name, "Example");
    assert.equal(root.transform.scale[0], 1.5);
    assert.equal(doc.scenes![sceneId].objects.length, before.scenes![sceneId].objects.length + 3);
    for (const object of Object.values(doc.objects!).filter(({ parentId }) => parentId === rootId)) {
      const points = doc.meshes![object.dataId!].positions!;
      assert.ok(points.filter((_, i) => i % 3 === 2).every((z) => z * root.transform.scale[2] + root.transform.location[2] > 0));
      assert.equal(doc.materials![object.materials![0]].baseColor, "#ff00bc");
    }
    assert.equal(useViewportStore.getState().selection.active, rootId);
    const built = buildScene(doc, sceneId);
    assert.equal(built.objectsById.get(rootId)!.children.length, 2);
    built.dispose();

    historyCommands.undo();
    assert.deepEqual(getDocument().objects, before.objects);
    assert.deepEqual(getDocument().meshes, before.meshes);
    assert.deepEqual(getDocument().materials, before.materials);
    assert.deepEqual(getDocument().scenes, before.scenes);
    assert.equal(useViewportStore.getState().selection.active, null);
  });

  it("rejects external buffers, malformed files and imports completed after leaving the scene", async () => {
    const { sceneId } = enableFrame3d("frame")!;
    const before = getDocument();
    await assert.rejects(importGlbIntoFrameSpace(sceneId, file(makeGlbFixture({ buffers: [{ uri: "other.bin", byteLength: 168 }] }))), /embedded buffer/);
    await assert.rejects(importGlbIntoFrameSpace(sceneId, file(new ArrayBuffer(0))), /valid glTF/);
    await assert.rejects(importGlbIntoFrameSpace(sceneId, {
      ...file(makeGlbFixture()),
      arrayBuffer: async () => {
        useViewportStore.getState().setEditingSceneId(null);
        return makeGlbFixture();
      },
    }), /Reopen the frame/);
    assert.equal(getDocument(), before);
  });
});
