// node.ts — a dot with a label, as one mark.
//
//   plot.node({ channels: { x: {field:'x'}, y: {field:'y'}, text: {field:'label'} } })
//
// A preset over plain-mode `composite`: a `text` label and a `point` dot, with x/y
// stated once on the composite so both parts inherit them. It knows nothing about
// networks, reads no schema, and attaches no edits.
//
// The dot is the last part on purpose: a composite gives channel edits to its last
// part, and later parts draw on top, so `x: { edit: move() }` grabs the dot.

import { normalizeMarkOptions, markCommon } from './mark.ts';
import { MARK_OPTIONS } from '../vocabulary.ts';
import { withValuesChecked } from '../core/optionValues.ts';
import { composite, defaultNamed } from './composite.ts';
import { point } from './point.ts';
import { text } from './text.ts';

/** Channels that belong to the label. Everything else (fill, size, …) is the dot's. */
const LABEL_CHANNELS: string[] = ['text', 'fontSize', 'fontWeight', 'fontStyle', 'fontFamily', 'textAnchor', 'lineAnchor', 'dx', 'dy'];

/** Channels stated once on the composite so both parts get them. */
const SHARED_CHANNELS: string[] = ['x', 'y'];

/**
 * node — a dot with a label, over one row each.
 * @returns the parts, flattened by Elicit like any composite
 */
export function node(options: any = {}): any {
    const opts = normalizeMarkOptions(options, { mark: 'node', allow: MARK_OPTIONS.node });
    return withValuesChecked(() => nodeParts(opts));
}

function nodeParts(opts: any): any {
    const { channels = {}, shape, format } = opts;
    const common = markCommon(opts);
    const name = common.id || 'node';

    const shared: Record<string, any> = {};
    const dot: Record<string, any> = {};
    const label: Record<string, any> = {};
    for (const [key, spec] of Object.entries(channels)) {
        if (SHARED_CHANNELS.includes(key)) shared[key] = spec;
        else if (LABEL_CHANNELS.includes(key)) label[key] = spec;
        else dot[key] = spec;
    }

    const parts: any[] = [];
    // No `text` channel, no label.
    if (channels.text) {
        // The label sits 16 px above the dot unless `dy` says otherwise.
        parts.push(text({
            id: `${name}/label`,
            ...(format !== undefined ? { format } : {}),
            channels: { textAnchor: { value: 'middle' }, dy: { value: -16 }, ...label },
        }));
    }
    // Last: takes the composite's channel edits and draws on top.
    parts.push(point({
        id: `${name}/dot`,
        ...(shape !== undefined ? { shape } : {}),
        channels: dot,
    }));

    const glyph = composite({ ...common, id: name, channels: shared, parts });
    return common.id ? glyph : defaultNamed(glyph, name);
}
