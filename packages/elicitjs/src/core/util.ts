// util.ts — small helpers every layer shares. Imports only types.

import type { Feature } from './engine/types.ts';

/**
 * A value as a number for arithmetic: a Date by its time. Anything else is
 * returned as it is, so a category stays a string.
 */
export function numOf(v: any): any {
    return v instanceof Date ? v.getTime() : v;
}

/**
 * A series value as a grouping key: a Date groups by its time, so equal but
 * distinct Date objects share one series.
 */
export const seriesKeyOf = numOf;

/** `v` kept within `lo` and `hi`. When `lo` is above `hi` the answer is `lo`. */
export function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

export function degToRad(deg: number): number {
    return (deg * Math.PI) / 180;
}

/**
 * Does this feature draw the dataset's rows? An element draws a scale, a guide
 * draws state, and map chrome (`views: 'state'` on a mark) draws its own shapes.
 */
export function drawsRows(feature: Feature): boolean {
    return !feature.views || feature.views === 'data';
}

/** One key for a row of a table. */
export function rowKey(table: string, index: number): string {
    return `${table}\u0000${index}`;
}

/**
 * Run `cb` on the next animation frame, or in 16 ms where there are no frames.
 * @returns the handle `cancelFrame` takes
 */
export function requestFrame(cb: (time?: number) => void): any {
    return typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16);
}

export function cancelFrame(handle: any) {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle); else clearTimeout(handle);
}
