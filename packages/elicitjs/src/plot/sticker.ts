// sticker.ts — a note you can type into: a rounded box whose size follows the text.
//
//   plot.sticker({
//     channels: {
//       x:    { field: 'x', edit: move({ channels: ['x', 'y'] }) },
//       y:    { field: 'y' },
//       text: { field: 'note' },
//     },
//     edits: [editText()],          // double-click the body to type
//   })
//
// A preset over `composite` in plain mode: a `rect` body and a `text` label that
// both read one per-row `layout(d)` measurement. `width`/`height` channels pin the
// size per axis; a pinned width is also the width the text wraps at.
//
// Part order matters: the rect is first (painted behind) and owns every edit, so a
// drag or double-click lands on the box. The label is last and inert, so the
// engine makes it pointer-transparent. The composite itself gets no channels or
// edits, since it would hand them to its last part, the label.

import { color as parseColor } from 'd3';
import { normalizeMarkOptions, markCommon, rawChannel, withoutEdit, encodeChannel } from './mark.ts';
import { MARK_OPTIONS } from '../vocabulary.ts';
import { withValuesChecked } from '../core/optionValues.ts';
import { composite, defaultNamed } from './composite.ts';
import { rect } from './rect.ts';
import { text } from './text.ts';
import { noteBox, measureText } from '../core/measure.ts';
import { resolveFormat } from '../core/format.ts';
import type { Datum, FeatureNode, ScaleMap } from '../types.ts';

/** Channels that belong to the label. Everything else (fill, stroke, …) is the box's. */
const LABEL_CHANNELS: string[] = ['text', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily', 'textAnchor', 'lineAnchor', 'dx', 'dy'];

/** Channels given to both parts, so the label stays centred on the box and turns with it. */
const SHARED_CHANNELS = ['x', 'y', 'angle'];

/** Channels that size the box and turn its auto-sizing off. */
const SIZE_CHANNELS = ['width', 'height'];

/**
 * sticker — a rounded box with text in it, sized by the text.
 * @returns the parts, flattened by Elicit like any composite
 */
export function sticker(options: any = {}): any {
    const opts = normalizeMarkOptions(options, {
        mark: 'sticker',
        // Raw options, not channels: they describe the box and must not reach the label.
        except: ['padding', 'cornerRadius', 'maxWidth', 'minWidth', 'lineHeight'],
        allow: MARK_OPTIONS.sticker,
    });
    // Every part takes `where`, so a bad one stops here.
    if (typeof opts.where !== 'function') delete opts.where;
    return withValuesChecked(() => stickerParts(opts));
}

function stickerParts(opts: any): any {
    const {
        channels = {},
        padding = 10,
        cornerRadius = 6,
        maxWidth = 160,
        minWidth = 60,
        minHeight = 0,
        lineHeight,
        format,
    } = opts;
    const common = markCommon(opts);
    const name = common.id || 'sticker';

    const shared: Record<string, any> = {};
    const body: Record<string, any> = {};
    const label: Record<string, any> = {};
    for (const [key, spec] of Object.entries(channels)) {
        if (SHARED_CHANNELS.includes(key)) shared[key] = spec;
        else if (LABEL_CHANNELS.includes(key)) label[key] = spec;
        else body[key] = spec;
    }

    // Measurement needs a constant fontSize; a `{ field }` fontSize is measured at the default.
    const fontSize = (label.fontSize && (label.fontSize.value ?? label.fontSize)) || 13;
    // The label's constant font, so the box is measured in the font it draws in.
    const fontFamily = label.fontFamily && label.fontFamily.value;
    const textField = channels.text && channels.text.field;
    const textFn = channels.text && channels.text.fn;
    const textConst = channels.text && channels.text.value;
    // The label draws the formatted string, so the box is measured from it too.
    const shown = resolveFormat(format);

    /**
     * The width this row's text wraps at and the ceiling its box may grow to: the
     * pinned `width` (read raw, in pixels) if any, else `maxWidth`.
     */
    const boxWidth = (d: Datum, i: number, data: Datum[]): number => {
        const pinned = channels.width ? +rawChannel(channels, 'width', d, NaN, i, data) : NaN;
        return Number.isFinite(pinned) ? pinned : maxWidth;
    };

    /** One row's measured block, read by both parts. */
    const layout = (d: Datum, i: number, data: Datum[]) => {
        const raw = textField != null ? d[textField]
            : typeof textFn === 'function' ? textFn(d, i, data)
                : textConst;
        // `noteBox` lives in core/measure.ts so a `link` docking here gets the same box.
        return noteBox(shown(raw == null ? '' : raw), {
            padding,
            maxWidth: boxWidth(d, i, data),
            minWidth,
            minHeight,
            fontSize: +fontSize || 13,
            fontFamily,
            lineHeight,
        });
    };

    const bodyChannels: Record<string, any> = { ...body, ...shared, cornerRadius: { value: cornerRadius } };
    // The body carries `text` without drawing it, so `editText` on the body has a
    // column to write; without it the typed string would be dropped.
    if (channels.text) bodyChannels.text = withoutEdit(channels.text);
    // Auto-size unpinned axes from the measured text, in pixels. A pinned `width` /
    // `height` field is pixels too, unless it states a scale.
    for (const ch of SIZE_CHANNELS) {
        if (bodyChannels[ch]) continue;
        const pick = ch === 'width'
            ? (b: any) => b.width
            : (b: any) => b.height;
        bodyChannels[ch] = { fn: (d: Datum, i: number, data: Datum[]) => pick(layout(d, i, data)) };
    }

    // What typing does when the text outgrows a pinned height (`editText({ overflow })`),
    // which the note at rest agrees with: 'grow' makes the pinned height a floor,
    // 'scroll' keeps it and clips the text to the box.
    const scroll = typingOf(common.edits, channels.text) === 'scroll';
    const pinnedHeight = !!channels.height;

    const bodyMark = rect({
        id: `${name}/body`,
        ...(common.edits ? { edits: common.edits } : {}),
        ...(common.table ? { table: common.table } : {}),
        channels: bodyChannels,
    });
    if (pinnedHeight && !scroll) {
        // Never shorter than its text: grown about its centre, as the box is placed.
        const tall = (d: Datum, i: number, data: Datum[]) => layout(d, i, data).height;
        const build = bodyMark.build;
        bodyMark.build = (rows: Datum[], scales: ScaleMap, w: number, h: number, ctx: any) =>
            build(rows, scales, w, h, ctx).map((n: any) => {
                if (!n || n.index == null || !Number.isFinite(n.height)) return n;
                const need = tall(rows[n.index], n.index, rows);
                return need > n.height ? { ...n, y: n.y - (need - n.height) / 2, height: need } : n;
            });
        const box = bodyMark.nodeBox;
        if (box) {
            bodyMark.nodeBox = (d: Datum, i: number, rows: Datum[], scales: ScaleMap, w: number, h: number) => {
                const b = box(d, i, rows, scales, w, h);
                return b ? { ...b, hh: Math.max(b.hh, tall(d, i, rows) / 2) } : b;
            };
        }
    }

    const labelMark = text({
        id: `${name}/label`,
        // Per row: wraps at the same `boxWidth` the rect draws at.
        wrap: (d: Datum, i: number, data: Datum[]) =>
            boxWidth(d, i, data) - padding * 2,
        ...(lineHeight !== undefined ? { lineHeight } : {}),
        ...(format !== undefined ? { format } : {}),
        channels: {
            textAnchor: { value: 'middle' },
            lineAnchor: { value: 'middle' },
            fontSize: { value: fontSize },
            ...label,
            // Same position and turn as the box, without the edit.
            ...Object.fromEntries(Object.entries(shared).map(([k, spec]) => [k, withoutEdit(spec)])),
        },
    });
    if (pinnedHeight && scroll) {
        // The lines the pinned box holds; the last one shown ends in an ellipsis.
        const build = labelMark.build;
        labelMark.build = (rows: Datum[], scales: ScaleMap, w: number, ht: number, ctx: any) =>
            build(rows, scales, w, ht, ctx).map((n: any) => {
                if (!n || n.index == null) return n;
                const h = +rawChannel(channels, 'height', rows[n.index], NaN, n.index, rows);
                if (!Number.isFinite(h)) return n;
                const size = +n.fontSize || 13;
                const step = n.lineHeight != null ? n.lineHeight : Math.round(size * 1.35);
                const fits = Math.max(1, Math.floor((h - padding * 2) / step));
                const lines = Array.isArray(n.lines) ? n.lines : null;
                if (!lines || lines.length <= fits) return { ...n, clipLines: fits };
                const font = { fontSize: size, fontFamily: n.fontFamily, fontWeight: n.fontWeight };
                const kept = lines.slice(0, fits);
                kept[fits - 1] = ellipsized(kept[fits - 1], n.wrapWidth, font);
                return { ...n, lines: kept, clipLines: fits };
            });
    }

    // The label keeps the theme's text ink while it reads on the body. A light ink
    // on a light body (a dark theme over a light fill) takes a dark one, and back.
    if (body.fill) {
        const build = labelMark.build;
        labelMark.build = (rows: Datum[], scales: ScaleMap, w: number, h: number, ctx: any) =>
            build(rows, scales, w, h, ctx).map((n: FeatureNode) => {
                if (!n || n.index == null || n.fill == null) return n;
                const under = luminance(encodeChannel(scales, bodyChannels, 'fill', rows[n.index], null, n.index, rows));
                const ink = luminance(n.fill);
                if (under == null || ink == null || contrast(under, ink) >= MIN_CONTRAST) return n;
                return { ...n, fill: under > 0.4 ? DARK_INK : LIGHT_INK };
            });
    }

    const parts: any[] = [
        // First: the body paints behind the label and owns every edit.
        bodyMark,
        // Last: drawn on top and inert, so it can't swallow a gesture aimed at the body.
        labelMark,
    ];

    // The composite gets nothing editable, so it can't route edits to the label.
    const glyph = composite({ id: name, table: common.table, tip: common.tip, clip: common.clip, motion: common.motion, contains: common.contains, where: common.where, channels: {}, parts });
    return common.id ? glyph : defaultNamed(glyph, name);
}

// Below this contrast ratio a label's ink does not read on its body.
const MIN_CONTRAST = 3;
const DARK_INK = '#1f2937';
const LIGHT_INK = '#f9fafb';

/** A CSS colour's relative luminance (WCAG), or null when it is not a colour. */
function luminance(value: any): number | null {
    const c = typeof value === 'string' ? parseColor(value) : null;
    if (!c) return null;
    const { r, g, b } = c.rgb();
    const lin = (v: number) => {
        const u = v / 255;
        return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The `overflow` of the typing edit on a sticker: in its `edits`, or on its `text` channel. */
function typingOf(edits: any, textChannel: any): string | undefined {
    const onText = textChannel && textChannel.edit;
    const all = [...(Array.isArray(edits) ? edits : edits ? [edits] : []), ...(Array.isArray(onText) ? onText : onText ? [onText] : [])];
    const typing = all.find((e) => e && e.inline);
    return typing ? typing.overflow : undefined;
}

/** A line cut short to end in an ellipsis within `width`. */
function ellipsized(
    line: string,
    width: number | undefined,
    font: { fontSize?: number, fontFamily?: string, fontWeight?: any },
): string {
    let s = String(line).replace(/\s+$/, '');
    if (!width) return `${s}…`;
    while (s && measureText(`${s}…`, font) > width) s = s.slice(0, -1).replace(/\s+$/, '');
    return `${s}…`;
}
