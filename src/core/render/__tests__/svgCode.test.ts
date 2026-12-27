import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createLayer } from "../../document/factories";
import type { Layer } from "../../document/schema";
import { renderLayerMarkup } from "../../export/site/render";

const draw = (code: string, props: Record<string, unknown> = {}) =>
  renderLayerMarkup({ l: createLayer({ id: "l", archetype: "svgGroup", properties: { "svg.code": code, ...props } }) as Layer }, "l", { assetUrl: () => null });

describe("SVG code", () => {
  it("is drawn inline with its view box, and its ids belong to the layer", () => {
    const html = draw('<svg viewBox="0 0 20 10"><defs><path id="arc" d="M0 0H9"/></defs><text><textPath href="#arc">hi</textPath></text><rect stroke-width="2" filter="url(#ink)" width="4" height="4"/></svg>');
    assert.match(html, /viewBox="0 0 20 10"/);
    assert.match(html, /id="l-arc"/);
    assert.match(html, /href="#l-arc"/);
    assert.match(html, /url\(#l-ink\)/);
    assert.match(html, /stroke-width="2"/);
  });
  it("never draws a script, a handler or an outside address", () => {
    const html = draw('<svg viewBox="0 0 1 1" onload="x()"><script>x()</script><a href="https://e.example"><path d="M0 0"/></a><rect onclick="x()" fill="url(https://e.example/a)"/></svg>');
    assert.doesNotMatch(html, /script|onload|onclick|e\.example/);
  });
  it("lets Style code win over the size of the box, and over a text's own typography", () => {
    assert.match(draw('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>', { "style.custom": "width: 50cqw" }), /width:50cqw/);
    const text = renderLayerMarkup({ t: createLayer({ id: "t", archetype: "text", properties: { "content.text": "a", "typography.fontSize": 20, "style.custom": "font-size: clamp(10px, 5vw, 90px)" } }) as Layer }, "t", { assetUrl: () => null });
    assert.match(text, /font-size:clamp\(10px, 5vw, 90px\)/);
    assert.doesNotMatch(text, /font-size:20px/);
  });
  it("puts a typed shorthand after the frame's own longhand, which would undo it", () => {
    const html = renderLayerMarkup({ c: createLayer({ id: "c", archetype: "container", properties: { "style.custom": "background: red" } }) as Layer }, "c", { assetUrl: () => null });
    assert.ok(html.lastIndexOf("background:red") > html.lastIndexOf("background-color:"));
  });
});
