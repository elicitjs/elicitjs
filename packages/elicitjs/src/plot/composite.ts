// composite.ts — a glyph: a named group of ordinary marks over the chart's one
// dataset. A part whose channel carries an `edit` is a handle; the other parts
// rebuild from the edited rows on the next render.
//
// Plain mode: every part uses the chart's scales. Box mode: a part that states a
// channel in local units (`frame:`) switches it on; the composite's own x/y/size
// then define a per-row box, and local channels encode through a real per-row
// scale (`createFrameScale`) stamped as `node.frame` so edits invert through it.
// In box mode the output is [box, ...parts]; the box is first so it sits at the
// bottom of the glyph. Each part stays its own feature, so a drag on one part
// cannot reach another. See MARK_CONTRACTS.md and .claude/rules/marks.md.

import { normalizeMarkOptions, encodeChannel, positionalKeys, themeOf, withoutEdit } from './mark.ts';
import { MARK_OPTIONS } from '../vocabulary.ts';
import { createFrameScale, bandwidthOf, isBand, scaleKey } from '../core/scales.ts';
import {
    frameSpecOf, normalizeFrameKey, frameFamilyOf, frameLocalRange, channelRange
} from '../core/encoding.ts';
import { warn } from '../core/dev.ts';
import { isDiscreteMeasure } from '../core/encoding.ts';
import type { CompositeOptions, Datum, FeatureNode, ScaleMap, Theme } from '../types.ts';
import type { Feature } from '../core/engine/types.ts';

// The channels that define the box. In box mode they don't trickle to parts.
const FRAME_KEYS = ['x', 'y', 'size'];

// Channels about the glyph as one node. They go on one feature (the box in box
// mode, else the first shaped part), never on every part.
const GLYPH_KEYS = ['ports', 'fold'];

// Counts composite calls so every glyph gets its own paint group.
let glyphSeq = 0;

/**
 * Mark a glyph's features as named by default, not by the author. The engine
 * numbers the second such glyph in a chart (`sticker#2/body`), so two unnamed
 * glyphs never share part ids.
 * @param name the default name their ids start with
 */
export function defaultNamed(features: Feature[], name: string): any[] {
    for (const f of features) f.defaultName = name;
    return features;
}

/**
 * Shallow-merge composite channels under part channels; part keys win. Unless
 * `keepEdit`, inherited channels lose their `edit`, so only the last part keeps them.
 */
function mergeChannels(
    groupChannels: Record<string, any>,
    partChannels: Record<string, any>,
    keepEdit: boolean,
): Record<string, any> {
    const merged: Record<string, any> = {};
    for (const [name, spec] of Object.entries(groupChannels || {})) {
        if (!spec) continue;
        merged[name] = !keepEdit && spec.edit ? withoutEdit(spec) : spec;
    }
    for (const [name, spec] of Object.entries(partChannels || {})) {
        if (spec !== undefined) merged[name] = spec;
    }
    return merged;
}

/**
 * Desugar every `frame:` shorthand in a channel map, in place: marks close over
 * their channels object, so it must not be replaced.
 * @returns the same object
 */
function desugarFrame(channels: Record<string, any>): Record<string, any> {
    for (const [name, spec] of Object.entries(channels || {})) {
        const next = normalizeFrameKey(spec);
        if (next !== spec) channels[name] = next;
    }
    return channels;
}

function hasFrameChannel(channels: Record<string, any>): boolean {
    return Object.values(channels || {}).some((spec) => !!frameSpecOf(spec));
}

/**
 * The box's default half-size when no `size` is given: half a category slot, else
 * 35% of the smaller plot side.
 */
function defaultHalfSize(scales: ScaleMap, width: number, height: number): number {
    const slots: number[] = [];
    if (isBand(scales.x)) slots.push(bandwidthOf(scales.x, 0));
    if (isBand(scales.y)) slots.push(bandwidthOf(scales.y, 0));
    const slot = slots.filter((s) => s > 0);
    return slot.length ? Math.min(...slot) / 2 : Math.min(width, height) * 0.35;
}

/** One row's box (origin and half-size), shared by the box feature and every part. */
function frameBox(
    scales: ScaleMap,
    groupChannels: Record<string, any>,
    d: Datum,
    index: number,
    data: Datum[],
    width: number,
    height: number,
): { cx: number, cy: number, r: number } {
    const fallbackR = defaultHalfSize(scales, width, height);
    return {
        cx: encodeChannel(scales, groupChannels, 'x', d, width / 2, index, data),
        cy: encodeChannel(scales, groupChannels, 'y', d, height / 2, index, data),
        r: encodeChannel(scales, groupChannels, 'size', d, fallbackR, index, data),
    };
}

/**
 * Whether a local channel's field is discrete (channel `type`, else
 * the schema's).
 * @param spec the ChannelSpec
 */
function isDiscreteField(spec: any, schema: Record<string, any>): boolean {
    if (!spec || spec.field == null) return false;
    const fieldSpec = schema && schema[spec.field];
    const measure = spec.type || (fieldSpec && fieldSpec.type);
    return isDiscreteMeasure(measure);
}

/**
 * The value domain of one local channel: the schema's domain for a `{ field }`,
 * the local range itself for a `{ datum }` constant.
 * @param spec the ChannelSpec
 */
function frameDomain(spec: any, localRange: number[], schema: Record<string, any>): any[] {
    if (spec.field == null) return localRange;
    const fieldSpec = schema && schema[spec.field];
    const domain = fieldSpec && fieldSpec.domain;
    // A discrete field keeps every category as a stop.
    if (Array.isArray(domain) && domain.length && isDiscreteField(spec, schema)) return domain.slice();
    if (Array.isArray(domain) && domain.length) return [domain[0], domain[domain.length - 1]];
    warn(
        'schema-incomplete', `frame:domain:${spec.field}`,
        `field "${spec.field}" is encoded in a composite's local frame, but the schema ` +
        `declares no domain for it — a frame maps the field's DOMAIN onto the glyph's local ` +
        `box, so without one it falls back to [0, 1]. Declare it: ` +
        `schema: { ${spec.field}: { type: "quantitative", domain: [lo, hi] } }.`
    );
    return [0, 1];
}

/**
 * The frame scale map for one row: one scale per local channel of this part.
 * @param channels the part's channel map
 * @param names the local channel names
 */
function frameScales(
    channels: Record<string, any>,
    names: string[],
    box: { cx: number, cy: number, r: number },
    schema: Record<string, any>,
    dims: { width: number, height: number },
    theme: Theme,
): Record<string, any> {
    const out: Record<string, any> = {};
    for (const name of names) {
        const spec = channels[name];
        const frameSpec = frameSpecOf(spec) || {};
        const family = frameFamilyOf(name);
        // A channel with no local box (angle, curvature) uses its default range.
        const localRange = frameSpec.range
            || frameLocalRange(name)
            || channelRange(name, 'linear', dims, theme);
        const scale = createFrameScale({
            domain: frameDomain(spec, localRange, schema),
            localRange,
            origin: family === 'x' ? box.cx : family === 'y' ? box.cy : 0,
            halfSize: box.r,
            family,
            discrete: isDiscreteField(spec, schema),
        });
        // Published under both keys so it shadows the global scale either way
        // it is looked up; otherwise the part would encode through the chart's scale.
        if (scale) {
            out[name] = scale;
            if (spec && spec.field != null) out[scaleKey(name, spec.field)] = scale;
        }
    }
    return out;
}

/**
 * The travel descriptors (`node.dm`) for a part's editable local channels, drawn
 * by `guide: { track: true }`. Only positional (x/y) channels get one; a magnitude
 * or angle has no straight track.
 * @param names the local channel names
 * @param frame the per-datum frame scales
 */
function frameTracks(
    channels: Record<string, any>,
    names: string[],
    frame: Record<string, any>,
): { x?: any, y?: any } | null {
    const dm: Record<string, any> = {};
    for (const name of names) {
        const spec = channels[name];
        const scale = frame[name];
        if (!spec || !spec.edit || spec.field == null || !scale) continue;
        const axis = frameFamilyOf(name);
        if (axis !== 'x' && axis !== 'y') continue;
        const domain = scale.domainConfig || [];
        if (domain.length < 2 || dm[axis]) continue;
        const loVal = domain[0];
        const hiVal = domain[domain.length - 1];
        dm[axis] = {
            channel: name,
            field: spec.field,
            pxAt0: scale.encode(loVal),
            pxAt1: scale.encode(hiVal),
            loVal,
            hiVal,
        };
    }
    return Object.keys(dm).length ? dm : null;
}

/**
 * @returns the parts (plus the box, in box mode), as features for
 *   Elicit's flattened `features` list
 */
export function composite(options: CompositeOptions = {}): any[] {
    // This glyph's paint group, per call (not per id) so two id-less composites stay apart.
    const glyph = `glyph#${++glyphSeq}`;
    // Desugar top-level shorthands (fill, angle, size, …) into composite channels.
    const opts = normalizeMarkOptions(options, { mark: 'composite', allow: MARK_OPTIONS.composite });
    const {
        id,
        parts = [],
        edits,
        // Stamped onto the box and every part, since each resolves its own table.
        table,
        // Stamped on the box and every part that does not state its own.
        clip,
        motion,
        // Forwarded to the box (box mode) or the first shaped part (plain mode).
        contains,
        // The rows the glyph draws: stamped on the box and every part that states none.
        where,
        // A tooltip for the glyph's rows: forwarded to its shaped part in both modes
        // (the box draws only a `hit` node, which a tip never reads).
        tip,
        channels: groupChannels = {},
        // Stamped onto parts that don't state their own.
        discreteScale = 'band'
    } = opts;

    const name = id || 'composite';
    const last = parts.length - 1;

    // Fold `frame:` sugar away first so `frameSpecOf` is the one reader of "is this local".
    desugarFrame(groupChannels);
    for (const part of parts) desugarFrame(part.channels || (part.channels = {}));

    // Box mode comes from a part's local channel, never from the composite's own
    // x/y: plain glyphs set those so parts inherit them.
    const boxed = parts.some((p: any) => hasFrameChannel(p.channels))
        || Object.entries(groupChannels).some(
            ([key, spec]) => !FRAME_KEYS.includes(key) && frameSpecOf(spec)
        );

    // In box mode x/y/size describe the box, so they don't trickle.
    const trickle: Record<string, any> = {};
    for (const [key, spec] of Object.entries(groupChannels)) {
        if (boxed && FRAME_KEYS.includes(key)) continue;
        if (GLYPH_KEYS.includes(key)) continue;
        trickle[key] = spec;
    }
    const stated = (key: string) => groupChannels[key] != null;
    // The glyph's shape, not its label: a `node()`'s dot, not its name.
    const shaped = parts.filter((p: any) => typeof p.nodeBox === 'function');
    const host = shaped.find((p: any) => !p.labelBox) || shaped[0] || parts[0];
    if (!boxed && (GLYPH_KEYS.some(stated) || contains !== undefined)) {
        for (const key of GLYPH_KEYS) {
            if (host && stated(key)) (host.channels || (host.channels = {}))[key] = groupChannels[key];
        }
        if (host && contains !== undefined && host.contains === undefined) host.contains = contains;
    }
    if (host && tip !== undefined && host.tip === undefined) host.tip = tip;

    const wrapped = parts.map((part: any, i: number) => {
        // Mutate `channels` in place: build() closes over this object, so a new
        // map would leave build() on the old one.
        const closed = part.channels;
        // The offsets this part takes from the glyph, not from its own options.
        const trickled = ['dx', 'dy'].filter((key) => trickle[key] && closed[key] === undefined);
        const merged = mergeChannels(trickle, { ...closed }, i === last);
        for (const key of Object.keys(closed)) delete closed[key];
        Object.assign(closed, merged);

        let framed = Object.keys(closed).filter((ch) => frameSpecOf(closed[ch]));

        if (framed.length) {
            // A local part that states no position sits at the box's origin.
            for (const axis of ['x', 'y']) {
                if (closed[axis] === undefined) {
                    closed[axis] = { datum: 0, scale: 'frame' };
                    framed.push(axis);
                }
            }
        }

        if (framed.length && part.supportsSeries) {
            warn(
                'degraded-drawing', `composite:series:${name}:${i}`,
                `composite "${name}" contains a series mark (${part.type || 'a line-family mark'}) ` +
                `with local (frame) channels. A frame is per ROW, so the mark is built one row at a ` +
                `time and cannot group rows into a series. Position it on the global scales, or ` +
                `move it out of the composite.`
            );
        }

        // A local part is built one row at a time. `row` holds that row's place in
        // the table, so a `{ fn }` channel is still called as fn(d, i, data).
        const row: { index: number, data: Datum[] | null } = { index: -1, data: null };
        if (framed.length) {
            for (const [key, spec] of Object.entries<any>(closed)) {
                if (!spec || typeof spec.fn !== 'function') continue;
                const fn = spec.fn;
                closed[key] = {
                    ...spec,
                    fn: (d: Datum, i: number, data: Datum[]) =>
                        (row.data ? fn(d, row.index, row.data) : fn(d, i, data)),
                };
            }
        }

        const inner = part.build;
        const build = !framed.length ? inner : (
            function (this: any, 
                currentData: Datum[],
                scales: ScaleMap,
                width: number,
                height: number,
                ctx?: any,
            ): FeatureNode[] {
                const schema = (scales as any).schema || {};
                const theme = themeOf(scales);
                const dims = { width, height };
                const out: FeatureNode[] = [];
                for (let index = 0; index < currentData.length; index++) {
                    const d = currentData[index];
                    const box = frameBox(scales, groupChannels, d, index, currentData, width, height);
                    const frame = frameScales(closed, framed, box, schema, dims, theme);
                    const tracks = frameTracks(closed, framed, frame);
                    row.index = index;
                    row.data = currentData;
                    let nodes: FeatureNode[];
                    try {
                        nodes = inner.call(this, [d], { ...scales, ...frame }, width, height, ctx) || [];
                    } finally {
                        row.data = null;
                    }
                    for (const node of nodes) {
                        // The inner build saw a one-row dataset, so its index is 0.
                        node.index = index;
                        node.data = d;
                        // So an edit inverts through the scales this node was encoded with.
                        node.frame = frame;
                        if (tracks && node.dm == null) node.dm = tracks;
                        out.push(node);
                    }
                }
                return out;
            }
        );

        return {
            ...part,
            channels: closed,
            build,
            // A local part has no box in scene pixels, so it cannot stand for a node.
            nodeBox: framed.length ? undefined : part.nodeBox,
            // A local part's box in scene pixels, through this row's frame: the box
            // asks its body part for the outline links meet.
            localNodeBox: framed.length && typeof part.nodeBox === 'function' && !part.labelBox
                ? (d: Datum, index: number, rows: Datum[],
                    scales: ScaleMap, width: number, height: number) => {
                    const box = frameBox(scales, groupChannels, d, index, rows, width, height);
                    const frame = frameScales(closed, framed, box, scales.schema || {}, { width, height }, themeOf(scales));
                    row.index = index;
                    row.data = rows;
                    try {
                        return part.nodeBox(d, 0, [d], { ...scales, ...frame }, width, height);
                    } finally {
                        row.data = null;
                    }
                }
                : undefined,
            labelBox: part.labelBox,
            ...(trickled.length ? { trickled } : {}),
            // Paint group: the engine orders it by row, then part, so each glyph
            // paints whole (core/scene.ts `paintOrder`).
            glyph,
            // Refresh xKey/yKey from the merge, which may have added x/y.
            xKey: (closed.x && closed.x.field) || part.xKey,
            yKey: (closed.y && closed.y.field) || part.yKey,
            // Stable ids: the engine keys scene nodes and driver sessions by feature id.
            id: part.id || `${name}/${i}`,
            table: part.table || table,
            clip: part.clip != null ? part.clip : clip,
            motion: part.motion != null ? part.motion : motion,
            where: part.where != null ? part.where : where,
            discreteScale: part.discreteScale || discreteScale,
            // Composite-level edits go on the last part only, so they fire once.
            // In box mode they go on the box instead.
            edits: !boxed && i === last && edits ? [...edits, ...(part.edits || [])] : part.edits,
        };
    });

    // An offset on the glyph moves only the parts that draw text.
    for (const ch of ['dx', 'dy']) {
        if (trickle[ch] && !wrapped.some((p: any) => (p.rawChannels || []).includes(ch))) {
            warn('ignored-channel', `composite:${name}:${ch}`, `composite "${name}" has \`${ch}\`, but none of its parts reads it, so it is ignored. ` +
                `\`dx\`/\`dy\` offset text only. To move a shape, change its position channels.`, { at: ch });
        }
    }

    if (!boxed) return id ? wrapped : defaultNamed(wrapped, name);

    // The box: drawn first so it sits beneath every part. It carries the global
    // x/y/size and one transparent circle per row to grab the whole glyph.
    const boxChannels: Record<string, any> = {};
    for (const key of FRAME_KEYS) {
        const spec = groupChannels[key];
        // A local channel would measure the box against itself.
        if (!spec || frameSpecOf(spec)) continue;
        boxChannels[key] = spec;
    }
    for (const key of GLYPH_KEYS) if (groupChannels[key] != null) boxChannels[key] = groupChannels[key];

    // Set `pointerEvents` only when grabbable; otherwise the engine makes the box
    // inert, so an immovable glyph doesn't swallow plane gestures.
    const grabbable = !!(edits && edits.length)
        || FRAME_KEYS.some((key) => boxChannels[key] && boxChannels[key].edit);

    const box = {
        id: `${name}/frame`,
        type: 'composite',
        // As a `hit` node it stays at the bottom of the paint group.
        glyph,
        channels: boxChannels,
        edits,
        table,
        clip,
        motion,
        contains,
        where,
        discreteScale,
        ...positionalKeys(boxChannels),
        /** The glyph as a network node: its body part's box and outline. Links and `ports` dock to it. */
        nodeBox: (row: Datum, index: number, rows: Datum[], scales: ScaleMap, width: number, height: number) => {
            // The outline of the part that draws the glyph's body (the first local
            // part declaring a box: a face's head), else the frame's circle.
            const body = wrapped.find((p: any) => p.localNodeBox);
            const own = body && body.localNodeBox(row, index, rows, scales, width, height);
            if (own && [own.cx, own.cy, own.hw, own.hh].every(Number.isFinite)) return own;
            const b = frameBox(scales, groupChannels, row, index, rows, width, height);
            return { cx: b.cx, cy: b.cy, hw: b.r, hh: b.r, round: true };
        },
        build: (currentData: Datum[], scales: ScaleMap, width: number, height: number): FeatureNode[] => currentData.map((d, index) => {
            const b = frameBox(scales, groupChannels, d, index, currentData, width, height);
            return {
                type: 'circle',
                cx: b.cx,
                cy: b.cy,
                r: b.r,
                // Invisible but hit-testable across the whole box.
                fill: 'none',
                stroke: 'none',
                // Tagged `data-hit` by the renderer.
                hit: true,
                ...(grabbable ? { pointerEvents: 'all' } : {}),
                data: d,
                index,
            } as any;
        }),
    };

    const all = [box, ...wrapped];
    return id ? all : defaultNamed(all, name);
}
