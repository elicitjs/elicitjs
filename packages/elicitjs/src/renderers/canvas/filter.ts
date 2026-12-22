// CSS filters for a browser whose 2D context has no `filter` (Safari): the colour
// functions and blur run on the pixels, and a drop shadow is the context's own.

/** An amount: `0.8`, `80%`, or the default when none is given. */
const amount = (arg: string, none: number = 1) => {
    const v = parseFloat(arg);
    return Number.isFinite(v) ? (/%\s*$/.test(arg) ? v / 100 : v) : none;
};

/** Every channel scaled and shifted alike. */
const linear = (k: number, add: number = 0) => [k, 0, 0, add, 0, k, 0, add, 0, 0, k, add];

/** The spec's saturate matrix; `s` 0 is grey. */
const saturate = (s: number) => [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0,
];

/** @param a the amount, 0 to 1 */
const sepia = (a: number) => {
    const k = 1 - Math.min(1, a);
    return [
        0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0,
        0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0,
        0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k, 0,
    ];
};

/** @param arg an angle */
const hueRotate = (arg: string) => {
    const v = parseFloat(arg) || 0;
    const rad = /turn/.test(arg) ? v * 2 * Math.PI : /grad/.test(arg) ? v * Math.PI / 200 : /rad/.test(arg) ? v : v * Math.PI / 180;
    const c = Math.cos(rad), s = Math.sin(rad);
    return [
        0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0,
        0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0,
        0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0,
    ];
};

/** Each colour function as rows of r, g, b and a shift (0 to 1). */
const COLOUR: Record<string, (arg: string) => number[]> = {
    brightness: (a) => linear(amount(a)),
    contrast: (a) => linear(amount(a), 0.5 - 0.5 * amount(a)),
    invert: (a) => linear(1 - 2 * Math.min(1, amount(a)), Math.min(1, amount(a))),
    saturate: (a) => saturate(amount(a)),
    grayscale: (a) => saturate(1 - Math.min(1, amount(a))),
    sepia: (a) => sepia(amount(a)),
    'hue-rotate': hueRotate,
};

function recolour(px: Uint8ClampedArray, m: number[]) {
    for (let i = 0; i < px.length; i += 4) {
        if (!px[i + 3]) continue;
        const r = px[i], g = px[i + 1], b = px[i + 2];
        px[i] = m[0] * r + m[1] * g + m[2] * b + m[3] * 255;
        px[i + 1] = m[4] * r + m[5] * g + m[6] * b + m[7] * 255;
        px[i + 2] = m[8] * r + m[9] * g + m[10] * b + m[11] * 255;
    }
}

/**
 * A Gaussian blur as three box blurs each way, the approximation the filter spec
 * gives. Works on premultiplied colour, so a clear pixel lends none.
 * @param sigma in px
 */
function blur(px: Uint8ClampedArray, w: number, h: number, sigma: number) {
    const r = Math.round((sigma * 3 * Math.sqrt(2 * Math.PI) / 4 + 0.5 - 1) / 2);
    if (r < 1) return;
    let from = new Float32Array(px.length);
    for (let i = 0; i < px.length; i += 4) {
        const a = px[i + 3] / 255;
        from[i] = px[i] * a; from[i + 1] = px[i + 1] * a; from[i + 2] = px[i + 2] * a; from[i + 3] = px[i + 3];
    }
    let to = new Float32Array(px.length);
    const size = 2 * r + 1;
    /** One pass along lines of `n` px, `step` apart. */
    const pass = (lines: number, line: number, n: number, step: number) => {
        for (let l = 0; l < lines; l++) for (let c = 0; c < 4; c++) {
            const at = l * line + c;
            let sum = 0;
            for (let k = 0; k < Math.min(r, n); k++) sum += from[at + k * step];
            for (let k = 0; k < n; k++) {
                if (k + r < n) sum += from[at + (k + r) * step];
                if (k - r > 0) sum -= from[at + (k - r - 1) * step];
                to[at + k * step] = sum / size;
            }
        }
        [from, to] = [to, from];
    };
    for (let k = 0; k < 3; k++) { pass(h, w * 4, w, 4); pass(w, 4, h, w * 4); }
    for (let i = 0; i < px.length; i += 4) {
        const a = from[i + 3] / 255;
        px[i] = a ? from[i] / a : 0; px[i + 1] = a ? from[i + 1] / a : 0; px[i + 2] = a ? from[i + 2] / a : 0;
        px[i + 3] = from[i + 3];
    }
}

/**
 * Run a CSS filter over the corner of a canvas, in place. Lengths are in the
 * canvas's own px. A function it does not know (`url()`) leaves the picture as it is.
 */
export function filterPixels(ctx: CanvasRenderingContext2D, filter: string, w: number, h: number): void {
    for (const [, name, arg] of filter.matchAll(/([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/gi)) {
        const fn = name.toLowerCase();
        if (fn === 'drop-shadow' || fn === 'opacity') {
            // Redraw the picture over itself, once: with its shadow, or fainter.
            const copy = ctx.canvas.ownerDocument.createElement('canvas');
            copy.width = w;
            copy.height = h;
            const c = copy.getContext('2d');
            if (!c) continue;
            c.drawImage(ctx.canvas, 0, 0, w, h, 0, 0, w, h);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, w, h);
            if (fn === 'opacity') ctx.globalAlpha = Math.max(0, Math.min(1, amount(arg)));
            else {
                // The colour (a function, a hex or a name) stands before or after the lengths.
                const plain = arg.replace(/(\d)px/g, '$1');
                const colour = /[a-z-]+\([^)]*\)|#[\da-f]+|[a-z]+/i.exec(plain);
                const rest = colour ? plain.replace(colour[0], ' ') : plain;
                const [dx = 0, dy = 0, sigma = 0] = rest.trim().split(/\s+/).map((v) => parseFloat(v) || 0);
                ctx.shadowColor = colour ? colour[0] : '#000';
                ctx.shadowOffsetX = dx;
                ctx.shadowOffsetY = dy;
                ctx.shadowBlur = 2 * sigma; // the context's blur is twice the deviation
            }
            ctx.drawImage(copy, 0, 0);
            ctx.restore();
            continue;
        }
        const matrix = COLOUR[fn] && COLOUR[fn](arg);
        const sigma = fn === 'blur' ? parseFloat(arg) || 0 : 0;
        if (!matrix && !sigma) continue;
        let image;
        // A picture from another site makes the canvas unreadable: leave it as it is.
        try { image = ctx.getImageData(0, 0, w, h); } catch { return; }
        if (matrix) recolour(image.data, matrix); else blur(image.data, w, h, sigma);
        ctx.putImageData(image, 0, 0);
    }
}
