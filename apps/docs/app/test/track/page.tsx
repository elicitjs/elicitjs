"use client";

// Scratch page: compare ways to drag a track. Not linked from the nav.
import { useEffect, useRef } from "react";
import { DocShell } from "../../../components/DocShell";
import { Elicit, plot, edit, constraints } from "@elicit";

const { track } = plot;
const { snap } = constraints;

type Variant = { name: string; note: string; relative: boolean; motion: boolean };

const VARIANTS: Variant[] = [
  { name: 'move({ mode: "absolute" })', note: "The old default: the end goes to the pointer.", relative: false, motion: false },
  { name: 'move() — relative, the new default', note: "The point you grab walks along the route after the pointer; the end moves as far.", relative: true, motion: false },
  { name: 'move({ mode: "absolute" }) + motion: true', note: "The end goes to the pointer, and the bar fills along the route to it.", relative: false, motion: true },
  { name: "move() + motion: true", note: "Relative, eased.", relative: true, motion: true },
];

const moveOf = (v: Variant) => edit.move({ mode: v.relative ? "relative" : "absolute", guide: { track: true } });

// ── Du Bois wrapped bars ────────────────────────────────────────────────
const THRESH = 900, MAX = 2700, STEP = 0.35;
const X0 = 190, W = 400, TOP = 28, ROW = 74;
const wx = (v: number) => X0 + (v / THRESH) * W;
const wy = (level: number) => TOP + level * ROW;
function wrappedRoute(i: number) {
  let d = "";
  for (let lane = 0; lane < MAX / THRESH; lane++) {
    const [from, to] = lane % 2 === 0 ? [0, THRESH] : [THRESH, 0];
    const level = i + lane * STEP;
    d += `M${wx(from)},${wy(level)}L${wx(to)},${wy(level)}`;
  }
  return d;
}
function wrapped(v: Variant) {
  return Elicit({
    width: 640, height: 470,
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    theme: { background: "#ecdcc6" },
    data: [
      { course: "Business", students: 12 },
      { course: "Classical", students: 98 },
      { course: "Professional", students: 152 },
      { course: "Scientific", students: 161 },
      { course: "Normal", students: 383 },
      { course: "Industrial", students: 2252 },
    ],
    schema: {
      course: { type: "categorical" },
      students: { type: "quantitative", domain: [0, MAX] },
    },
    constraints: [snap({ step: 1 })],
    marks: [
      track({
        path: (d: any, i: number) => wrappedRoute(i),
        join: "round",
        motion: v.motion,
        channels: {
          length: { field: "students", edit: moveOf(v) },
          stroke: { value: "#5c4a3d" }, strokeWidth: { value: 9 },
        },
      }),
      plot.text({ channels: {
        x: { value: X0 - 14 }, y: { fn: (d: any, i: any) => wy(i) },
        text: { field: "students" },
        textAnchor: { value: "end" }, fontSize: { value: 12 }, fill: { value: "#3b2f27" },
      } }),
    ],
  });
}

// ── Du Bois spiral ──────────────────────────────────────────────────────
const CX = 330, CY = 290, R0 = 230, BAND = 12, PITCH = 6 * BAND;
const SMAX = 1600000, LENGTH = 1227;
const radius = (i: number) => R0 - i * BAND;
function spiralRoute(i: number) {
  let d = "", run = 0;
  let prev: number[] | null = null;
  for (let deg = 0; run < LENGTH; deg += 3) {
    const t = (deg * Math.PI) / 180, r = radius(i) - (PITCH * deg) / 360;
    const p = [CX + r * Math.sin(t), CY - r * Math.cos(t)];
    if (prev) run += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    d += `${prev ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    prev = p;
  }
  return d;
}
const COLOURS = ["#e8a2a2", "#8e9fd3", "#b39b7d", "#f0b02c", "#d6ccb8", "#dc1f45"];
function spiral(v: Variant) {
  return Elicit({
    width: 580, height: 540,
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    theme: { background: "#ecdcc6" },
    data: [
      { year: 1875, value: 21186 },
      { year: 1880, value: 498532 },
      { year: 1885, value: 736170 },
      { year: 1890, value: 1173624 },
      { year: 1895, value: 1322694 },
      { year: 1899, value: 1434975 },
    ],
    schema: {
      year: { type: "ordinal" },
      value: { type: "quantitative", domain: [0, SMAX] },
    },
    constraints: [snap({ step: 1 })],
    marks: [
      track({
        path: (d: any, i: number) => spiralRoute(i),
        motion: v.motion,
        channels: {
          length: { field: "value", edit: moveOf(v) },
          stroke: { fn: (d: any, i: any) => COLOURS[i] }, strokeWidth: { value: 9 },
        },
      }),
      plot.text({ channels: {
        x: { value: CX - 12 }, y: { fn: (d: any, i: any) => CY - radius(i) },
        text: { fn: (d: any) => `${d.year} — $${d.value.toLocaleString("en-US")}` },
        textAnchor: { value: "end" }, fontSize: { value: 11 }, fill: { value: "#3b2f27" },
      } }),
    ],
  });
}

function Mount({ variant, kind }: { variant: Variant; kind: "wrapped" | "spiral" }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const chart = kind === "wrapped" ? wrapped(variant) : spiral(variant);
    el.append(chart.dom());
    return () => { chart.destroy(); el.replaceChildren(); };
  }, [variant, kind]);
  return <div ref={host} />;
}

export default function TrackTest() {
  return (
    <DocShell>
      <h1>Track drags</h1>
      {VARIANTS.map((v) => (
        <section key={v.name} style={{ marginBottom: 48 }}>
          <h2><code>{v.name}</code></h2>
          <p>{v.note}</p>
          <Mount variant={v} kind="wrapped" />
          <Mount variant={v} kind="spiral" />
        </section>
      ))}
    </DocShell>
  );
}
