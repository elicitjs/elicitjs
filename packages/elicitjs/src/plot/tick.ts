import { isBand, bandSpan } from '../core/scales.ts';
import { encodeChannel, categoryOf, categorySlot, encodeAngle, resolveStyle, normalizeMarkOptions, themeOf, markDefaults, positionalKeys, markCommon, resolveValueAxis, missingValue, hasSpan, spanEnds, oriented } from './mark.ts';
import { MARK_OPTIONS } from '../vocabulary.ts';
import type { Datum, FeatureNode, Mark, Scale, ScaleMap } from '../types.ts';

// tick: a line segment at a value on one axis, spanning the other axis (a
// category band, or the full extent for a rug).
//
//   x: band,   y: linear  -> horizontal ticks (tickY): value on y, span the x band
//   x: linear, y: band     -> vertical ticks   (tickX): value on x, span the y band
//
// `tick` infers the value axis from the channels and scales; `tickY` / `tickX`
// force one. `inset` shrinks each end in px; `length` sets a fixed px span
// (centred on the span-axis channel when the mark has one).

/**
 * Pixel span for the non-value axis.
 * @param index row index, so a derived ({ fn }) channel sees (d, i, data)
 */
function resolveSpan(
    spanAxis: 'x' | 'y',
    scale: Scale,
    channels: Record<string, any>,
    scales: ScaleMap,
    datum: Datum,
    key: string,
    fullLength: number,
    inset: number,
    length: number | undefined,
    index?: number,
    data?: Datum[],
): [number, number] {
    // An explicit endpoint wins over the band (a glyph part in local units has no
    // band); a missing end is the baseline.
    if (hasSpan(channels, spanAxis)) return spanEnds(scales, channels, spanAxis, datum, index, data);
    // A fixed-length tick with a positional channel on the span axis: centre on
    // the datum (scatter / composite glyph), not on the band or plot midpoint.
    if (length != null && channels[spanAxis]) {
        const center = encodeChannel(scales, channels, spanAxis, datum, fullLength / 2, index, data);
        return [center - length / 2, center + length / 2];
    }
    // A nested `xOffset`/`yOffset` narrows the band to the row's sub-band.
    const slot = isBand(scale) ? categorySlot(scales, channels, spanAxis as 'x' | 'y', datum, key, index, data) : undefined;
    return bandSpan(scale, categoryOf(channels, spanAxis, datum, key, index, data), fullLength, { inset, length, slot });
}

export function tick(options: any = {}): Mark {
    const opts = normalizeMarkOptions(options, { mark: 'tick', allow: MARK_OPTIONS.tick });
    const {
        channels = {},
        inset = 0,
        length
    } = opts;

    const { xKey, yKey } = positionalKeys(channels);

    return {
        ...markCommon(opts),
        type: 'tick',
        channels,
        // A tick spans a band interval.
        discreteScale: 'band',
        xKey,
        yKey,
        build: (currentData: Datum[], scales: ScaleMap, width: number, height: number): FeatureNode[] => {
            const { x: xScale, y: yScale } = scales;

            // The value axis: explicit wins; otherwise the axis that isn't the
            // band (or the x1/x2, y1/y2 chord).
            const valueAxis = resolveValueAxis(channels, scales, { orientation: opts.orientation, extent: 'span' });

            const tickDefaults = markDefaults(scales, 'tick', { stroke: themeOf(scales).ink, strokeWidth: 2 });

            const out: any[] = [];
            currentData.forEach((d, i) => {
                // No tick for a row missing its value or its category.
                if (missingValue(channels, valueAxis, d)) return;
                if (missingValue(channels, valueAxis === 'x' ? 'y' : 'x', d)) return;
                const node = tickNode(d, i);
                if (node) out.push(node);
            });
            return out;

            function tickNode(d: Datum, i: number) {
                const style = resolveStyle(scales, channels, d, tickDefaults, i, currentData);

                const angle = encodeAngle(scales, channels, 'angle', d, 0, i, currentData);

                if (valueAxis === 'x') {
                    // Vertical tick: value on x (linear), span the y band.
                    const valuePos = encodeChannel(scales, channels, 'x', d, width / 2, i, currentData);
                    const [y1, y2] = resolveSpan('y', yScale, channels, scales, d, yKey, height, inset, length, i, currentData);
                    return {
                        type: 'line',
                        x1: valuePos,
                        x2: valuePos,
                        y1,
                        y2,
                        ...style,
                        data: d,
                        index: i,
                        bandAxis: 'y', // proximity measures distance along y (rows)
                        ...(angle ? { angle } : {}),
                    };
                }

                // Horizontal tick: value on y (linear), span the x band.
                const valuePos = encodeChannel(scales, channels, 'y', d, height / 2, i, currentData);
                const [x1, x2] = resolveSpan('x', xScale, channels, scales, d, xKey, width, inset, length, i, currentData);
                return {
                    type: 'line',
                    x1,
                    x2,
                    y1: valuePos,
                    y2: valuePos,
                    ...style,
                    data: d,
                    index: i,
                    bandAxis: 'x', // proximity measures distance along x (columns)
                    ...(angle ? { angle } : {}),
                };
            }
        }
    };
}

/** Horizontal ticks: value on y, spanning the x band. */
export const tickY = oriented(tick, 'vertical');

/** Vertical ticks: value on x, spanning the y band. */
export const tickX = oriented(tick, 'horizontal');
