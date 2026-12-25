import test from "node:test";
import assert from "node:assert/strict";
import { SvgContext } from "../src/core/index.ts";

test("paths are stroked and filled with their own style", () => {
  const c = new SvgContext(200, 100);
  c.fillStyle = "#101010";
  c.fillRect(0, 0, 200, 100);
  c.strokeStyle = "#ff0000";
  c.lineWidth = 2;
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(0, 0.5);
  c.lineTo(10.123456, 20);
  c.stroke();
  c.fillStyle = "#00ff00";
  c.beginPath();
  c.moveTo(1, 1);
  c.lineTo(5, 1);
  c.lineTo(3, 4);
  c.closePath();
  c.fill();
  const svg = c.toSvg();
  assert.match(svg, /^<\?xml[^>]*\?>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="200" height="100" viewBox="0 0 200 100">/);
  assert.match(svg, /<rect x="0" y="0" width="200" height="100" fill="#101010"\/>/);
  assert.match(svg, /<path d="M0 0\.5L10\.12 20" fill="none" stroke="#ff0000" stroke-width="2" stroke-linejoin="round"/);
  assert.match(svg, /<path d="M1 1L5 1L3 4Z" fill="#00ff00"\/>/);
  assert.ok(svg.trimEnd().endsWith("</svg>"));
});

test("dash, alpha and a path that was started again", () => {
  const c = new SvgContext(10, 10);
  c.strokeStyle = "#000";
  c.globalAlpha = 0.5;
  c.setLineDash([7, 5]);
  c.beginPath();
  c.moveTo(1, 1);
  c.lineTo(2, 2);
  c.stroke();
  c.setLineDash([]);
  c.beginPath(); // the old points are gone
  c.moveTo(3, 3);
  c.lineTo(4, 4);
  c.stroke();
  c.beginPath();
  c.stroke(); // an empty path draws nothing
  const svg = c.toSvg();
  assert.match(svg, /d="M1 1L2 2"[^>]*stroke-dasharray="7 5" stroke-opacity="0\.5"/);
  assert.match(svg, /d="M3 3L4 4"(?![^>]*dasharray)[^>]*stroke-opacity="0\.5"/);
  assert.equal((svg.match(/<path/g) ?? []).length, 2);
});

test("a full circle becomes two arcs", () => {
  const c = new SvgContext(50, 50);
  c.fillStyle = "#fff";
  c.beginPath();
  c.arc(10, 20, 5, 0, Math.PI * 2);
  c.fill();
  assert.match(c.toSvg(), /d="M15 20A5 5 0 1 1 5 20A5 5 0 1 1 15 20Z"/);
});

test("text: anchor, baseline, font and escaping", () => {
  const c = new SvgContext(50, 50);
  c.font = "11px system-ui, -apple-system, 'Segoe UI', sans-serif";
  c.fillStyle = "#666";
  c.textAlign = "center";
  c.fillText("a<b & \"c\"", 25, 30);
  c.textBaseline = "middle";
  c.textAlign = "right";
  c.strokeStyle = "#fff";
  c.lineWidth = 3;
  c.strokeText("-1.5", 40, 10);
  const svg = c.toSvg();
  assert.match(svg, /<text x="25" y="30" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="11" text-anchor="middle" fill="#666">a&lt;b &amp; &quot;c&quot;<\/text>/);
  assert.match(svg, /<text x="40" y="10"[^>]*text-anchor="end" dominant-baseline="middle" fill="none" stroke="#fff" stroke-width="3"[^>]*>-1\.5<\/text>/);
});

test("calls that SVG does not need are harmless", () => {
  const c = new SvgContext(5, 5);
  c.setTransform();
  c.clearRect();
  assert.ok(!c.toSvg().includes("<path"));
});
