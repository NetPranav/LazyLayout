import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { transport } from "@/core/time/transport";
import { useMotionModel } from "../store";

/** The timeline panel reads `wa` and `comp` as objects: a new one is a redraw of every layer row. */
describe("the motion model during playback", () => {
  afterEach(() => transport.reset());

  it("keeps the same work area and composition objects while only the time moves", () => {
    transport.play();
    const { wa, comp } = useMotionModel.getState();
    for (let i = 0; i < 10; i++) transport.tick(1 / 60);
    assert.equal(useMotionModel.getState().wa, wa);
    assert.equal(useMotionModel.getState().comp, comp);
  });

  it("still follows a work area that changes while playing", () => {
    transport.play();
    transport.setWorkArea({ start: 1, end: 2 });
    const { wa, fps } = useMotionModel.getState();
    assert.deepEqual(wa, { a: fps, b: 2 * fps });
  });
});
