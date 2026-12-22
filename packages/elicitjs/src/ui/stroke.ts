// Drive a drag edit from a button. Press and drag the button: the stroke starts
// on the row and follows the pointer. Click it instead: the stroke follows the
// pointer until the next press on the chart, and Escape abandons it.
import type { EditControl, Point, SceneRef, UiContext } from '../types.ts';

/**
 * @param el the button
 * @param name the edit
 * @param refOf the handle to start from, read at the press
 * @returns stop
 */
export function driveStroke(
    ctx: UiContext,
    el: HTMLElement,
    name: string,
    refOf: () => SceneRef | null,
    hooks: { onStart?: () => void, onDone?: () => void } = {},
): () => void {
    const { chart } = ctx;
    let live: EditControl | null = null;
    let release: (() => void) | null = null;

    // Press where the pointer is, so a relative edit travels as far as it does.
    const begin = (at: Point) => {
        const ref = refOf();
        if (!ref) return false;
        live = chart.control(name, ref);
        live.begin(at);
        el.dataset.active = '';
        if (hooks.onStart) hooks.onStart();
        return true;
    };
    const finish = (commit: boolean) => {
        const c = live;
        live = null;
        if (release) { release(); release = null; }
        delete el.dataset.active;
        if (c) { if (commit) c.end(); else c.cancel(); }
        if (hooks.onDone) hooks.onDone();
    };
    const to = (p: Point) => { if (live) live.emit({ type: 'drag', x: p.x, y: p.y }); };

    const off = ctx.drag(el, {
        start: ({ point }) => { if (live) finish(false); begin(point); },
        move: ({ point }) => to(point),
        end: ({ point }) => { to(point); finish(true); },
        cancel: () => finish(false),
        // A click arms it; the next press on the chart is the release.
        click: ({ point }) => {
            if (live) { finish(false); return; }
            if (!begin(point)) return;
            release = ctx.capture({
                move: to,
                press: (p) => { to(p); finish(true); },
                cancel: () => finish(false),
            });
        },
    });
    return () => { if (live) finish(false); off(); };
}
