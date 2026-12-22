// looks.ts — a look restyles how the finished chart is drawn. It changes no data,
// no scale and no hit geometry. Experimental: names and options may change.
//
// Two kinds, one list (`spec.looks`):
//   'geometry'  redraws scene nodes before they reach the renderer; any renderer.
//   'shader'    runs a fragment shader over the painted pixels; needs a renderer
//               that supports `shaders` (canvas).
// `scope` says what a look covers: 'marks' (the default; axes, labels and guides
// stay as drawn) or 'frame' (the whole chart).
import { warn, warnUnknownKeys } from './dev.ts';
import { LOOK_UNIVERSAL_OPTIONS } from '../vocabulary.ts';
import { warnOptionValues } from './optionValues.ts';
import type { FeatureNode, Look } from '../types.ts';

const LOOK_SCOPES = ['marks', 'frame'];

/**
 * Stamp a look descriptor with its keyword, kind and resolved scope.
 * @param type the factory name
 * @param options the author's options
 * @param body what the kind needs: `fragment` + `uniforms`, or `transform`
 */
export function makeLook(
    type: string,
    kind: 'shader' | 'geometry',
    options: any,
    body: Record<string, any>,
): Look {
    const scope = options && options.scope != null ? options.scope : 'marks';
    if (!LOOK_SCOPES.includes(scope)) {
        warn('invalid-value', `look:scope:${type}:${scope}`, `looks.${type}({ scope: ${JSON.stringify(scope)} }): scope is "marks" or "frame"; using "marks".`, { at: 'scope' });
    }
    return { type, kind, scope: LOOK_SCOPES.includes(scope) ? scope : 'marks', ...body } as any;
}

/**
 * Warn on look options outside `allow`.
 * @param look the factory name
 * @param allow the look's own option vocabulary
 */
export function warnUnknownLookOptions(look: string, options: any, allow: string[]): void {
    warnUnknownKeys(options, {
        call: `looks.${look}`, id: `lookopt:${look}`, what: 'look', subject: look,
        known: [...LOOK_UNIVERSAL_OPTIONS, ...allow],
    });
    warnOptionValues('looks', look, options, [...LOOK_UNIVERSAL_OPTIONS, ...allow], `looks.${look}`);
}

/** A number option within its range, or the default. Out of range warns and clamps. */
export function numberOption(
    look: string,
    name: string,
    value: any,
    fallback: number,
    min: number,
    max: number,
): number {
    if (value == null) return fallback;
    const n = +value;
    if (!Number.isFinite(n)) {
        warn('invalid-value', `lookopt:${look}:${name}:nan`, `looks.${look}({ ${name}: ${JSON.stringify(value)} }): expected a number; using ${fallback}.`, { at: name });
        return fallback;
    }
    // The type check has reported a value that only converts to a number.
    if (typeof value === 'number' && (n < min || n > max)) {
        warn('invalid-value', `lookopt:${look}:${name}:range`, `looks.${look}({ ${name}: ${n} }): ${name} runs from ${min} to ${max}; using ${Math.min(max, Math.max(min, n))}.`, { at: name });
    }
    return Math.min(max, Math.max(min, n));
}

/**
 * The chart's looks, in order. Anything that is not a look is reported and dropped.
 * @param looks `spec.looks`
 */
export function resolveLooks(looks: any): Look[] {
    if (looks == null) return [];
    const list = Array.isArray(looks) ? looks : [looks];
    return list.filter((look, i) => {
        const ok = look && typeof look === 'object' && (look.kind === 'shader' || look.kind === 'geometry');
        if (!ok) warn('invalid-value', `looks:notalook:${i}`, `looks[${i}] is not a look. A look comes from looks.* (looks.rough(), looks.sketch(), …).`, { path: `looks[${i}]` });
        return ok;
    });
}

/**
 * Is this node one a look of this scope covers? 'marks' is what draws data:
 * everything but the background (axes, grids, legends, titles), guides and
 * effect overlays.
 */
export function inScope(node: FeatureNode, scope: 'marks' | 'frame'): boolean {
    if (scope === 'frame') return true;
    return !node.background && !node.guide && !node.effect;
}

// ---- Shader looks ----------------------------------------------------------
// A shader look's `fragment` is GLSL ES 1.00 that defines `vec4 look(vec2 uv)`.
// It reads the painted chart from `u_frame` and returns the pixel at `uv`. Colour
// is premultiplied by alpha, in and out. Every renderer that runs shaders compiles
// the same source, built by `shaderSource`.

/** The vertex shader of the full-frame pass. `v_uv` runs 0..1, y up. */
export const SHADER_VERTEX = [
    'attribute vec2 a_pos;',
    'varying vec2 v_uv;',
    'void main() { v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, 0.0, 1.0); }',
].join('\n');

// What every fragment can use, besides its own uniforms.
const SHADER_PRELUDE = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec2 v_uv;',
    // The painted chart, premultiplied alpha.
    'uniform sampler2D u_frame;',
    // The frame's size in device px, and device px per chart px.
    'uniform vec2 u_resolution;',
    'uniform float u_pixelRatio;',
    // The look's `seed`.
    'uniform float u_seed;',
    // uv <-> chart px (origin top-left, y down: the space marks are drawn in).
    'vec2 chartPx(vec2 uv) { return vec2(uv.x, 1.0 - uv.y) * u_resolution / u_pixelRatio; }',
    'vec2 toUv(vec2 px) { vec2 n = px * u_pixelRatio / u_resolution; return vec2(n.x, 1.0 - n.y); }',
    // Noise in 0..1: `hash` per point, `noise` smooth between whole numbers.
    'float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);',
    '}',
].join('\n');

/** The names a look's own uniform may not take. */
const RESERVED_UNIFORM = /^(u_|gl_|webgl_|_webgl_)/;

/**
 * A look's uniforms, kept to what GLSL can declare: a number (float) or 2 to 4
 * numbers (vec2 / vec3 / vec4) under a plain identifier. Anything else warns.
 * @param look the factory name, for the message
 */
export function cleanUniforms(look: string, uniforms: any): Record<string, number | number[]> {
    const out: Record<string, number | number[]> = {};
    if (!uniforms || typeof uniforms !== 'object' || Array.isArray(uniforms)) return out;
    for (const [name, value] of Object.entries<any>(uniforms)) {
        const named = /^[A-Za-z][A-Za-z0-9_]*$/.test(name) && !RESERVED_UNIFORM.test(name);
        const numbers = Array.isArray(value) ? value : [value];
        const valued = numbers.length >= 1 && numbers.length <= 4 && numbers.every((n) => typeof n === 'number' && Number.isFinite(n));
        if (!named || !valued) {
            warn(
                'invalid-value', `look:uniform:${look}:${name}`,
                `looks.${look}({ uniforms: { ${name}: … } }): a uniform is a number or 2 to 4 numbers, ` +
                'under a name of letters, digits and "_" that does not start with "u_" or "gl_"; ignored.', { at: `uniforms.${name}` },
            );
            continue;
        }
        out[name] = Array.isArray(value) ? value.slice() : value;
    }
    return out;
}

/**
 * The full fragment source for a shader look: the prelude, its uniforms, its
 * `look`, and `main`. Error line numbers count from the look's own first line.
 */
export function shaderSource(look: Look): string {
    const uniforms = Object.entries(look.uniforms || {}).map(([name, value]) =>
        `uniform ${Array.isArray(value) ? (value.length === 1 ? 'float' : `vec${value.length}`) : 'float'} ${name};`);
    return [
        SHADER_PRELUDE,
        ...uniforms,
        '#line 0',
        look.fragment || '',
        'void main() { gl_FragColor = look(v_uv); }',
    ].join('\n');
}
