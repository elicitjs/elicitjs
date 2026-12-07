// @vitest-environment jsdom
// The canvas renderer's life outside one frame: a pointer frame still pending at
// destroy, mounting into a new container, a device-pixel-ratio change, and the
// image cache. jsdom has no 2D context, so the tests hand it a recorder.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { CanvasRenderer, setWarnings } from '../src/index.js';
import { bindPointerEvents } from '../src/renderers/pointer.js';
import { paintScene, IMAGE_CACHE_SIZE } from '../src/renderers/canvas/draw.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
setWarnings(false);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); setWarnings(false); });

/** A 2D context whose every method does nothing. */
const fake2d = () => new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
});

/** A render context the canvas renderer can draw with an empty scene. */
const contextOf = (container, more = {}) => ({
    container, width: 320, height: 200, margins: { left: 0, top: 0, right: 0, bottom: 0 },
    scene: { children: [] }, theme: {}, onEvent: () => {}, ...more,
});

describe('a pointer frame pending at destroy', () => {
    it('is cancelled by unbind, and a late one does nothing', async () => {
        const canvas = document.createElement('canvas');
        const events = [];
        let ctx = { scene: { children: [] }, width: 200, height: 200, margins: { left: 0, top: 0 }, planeOnTop: true, tracksPointer: true, onEvent: (e) => events.push(e) };
        const pointer = bindPointerEvents(canvas, () => ctx);
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
        const before = events.filter((e) => e.type === 'pointermove').length;
        pointer.unbind();
        ctx = null;
        await wait(40);
        expect(events.filter((e) => e.type === 'pointermove').length).toBe(before);
    });

    it('does not throw after the canvas renderer is destroyed', async () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(/** @type {any} */ (fake2d()));
        const container = document.createElement('div');
        document.body.appendChild(container);
        const events = [];
        const renderer = new CanvasRenderer();
        renderer.render(contextOf(container, { planeOnTop: true, tracksPointer: true, onEvent: (e) => events.push(e) }));
        const canvas = container.querySelector('canvas');
        canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 }));
        renderer.destroy();
        await wait(40);
        expect(events.some((e) => e.type === 'pointermove')).toBe(false);
        container.remove();
    });
});

describe('mounting into a new container', () => {
    it('removes the old canvas, its listeners and its size observer', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(/** @type {any} */ (fake2d()));
        const observers = [];
        vi.stubGlobal('ResizeObserver', class {
            constructor() { this.watched = []; this.live = true; observers.push(this); }
            observe(el) { this.watched.push(el); }
            disconnect() { this.live = false; }
        });
        const a = document.createElement('div');
        const b = document.createElement('div');
        document.body.append(a, b);
        const events = [];
        const renderer = new CanvasRenderer();
        renderer.render(contextOf(a, { responsive: 'scale', planeOnTop: true, onEvent: (e) => events.push(e) }));
        const old = a.querySelector('canvas');
        renderer.render(contextOf(b, { responsive: 'scale', planeOnTop: true, onEvent: (e) => events.push(e) }));
        const fresh = b.querySelector('canvas');

        expect(a.querySelector('canvas')).toBe(null);
        expect(fresh).not.toBe(null);
        old.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5 }));
        expect(events).toHaveLength(0);
        fresh.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5 }));
        expect(events.map((e) => e.type)).toEqual(['click']);
        // The first observer is let go; the live one watches the new canvas.
        expect(observers[0].live).toBe(false);
        const live = observers.filter((o) => o.live);
        expect(live).toHaveLength(1);
        expect(live[0].watched).toEqual([fresh]);
        renderer.destroy();
        a.remove(); b.remove();
    });
});

describe('a device-pixel-ratio change', () => {
    it('resizes the backing store, and destroy stops listening', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(/** @type {any} */ (fake2d()));
        const queries = [];
        vi.stubGlobal('matchMedia', (q) => {
            const mq = {
                media: q, listeners: new Set(),
                addEventListener: (type, fn) => { if (type === 'change') mq.listeners.add(fn); },
                removeEventListener: (type, fn) => { if (type === 'change') mq.listeners.delete(fn); },
            };
            queries.push(mq);
            return mq;
        });
        const prior = window.devicePixelRatio;
        Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true, writable: true });
        const container = document.createElement('div');
        document.body.appendChild(container);
        const renderer = new CanvasRenderer();
        renderer.render(contextOf(container));
        const canvas = container.querySelector('canvas');
        expect(canvas.width).toBe(320);

        const first = queries.find((q) => /resolution/.test(q.media) && q.listeners.size);
        expect(first.media).toMatch(/1dppx/);
        window.devicePixelRatio = 2;
        for (const fn of [...first.listeners]) fn({ matches: false });
        expect(canvas.width).toBe(640);
        expect(canvas.height).toBe(400);
        expect(first.listeners.size).toBe(0);
        const second = queries.filter((q) => /resolution/.test(q.media) && q.listeners.size);
        expect(second).toHaveLength(1);
        expect(second[0].media).toMatch(/2dppx/);

        renderer.destroy();
        expect(queries.every((q) => q.listeners.size === 0)).toBe(true);
        Object.defineProperty(window, 'devicePixelRatio', { value: prior, configurable: true, writable: true });
        container.remove();
    });
});

describe('the image cache', () => {
    const tile = (href) => ({ type: 'image', background: true, href, x: 0, y: 0, width: 10, height: 10 });

    it('keeps at most a fixed number of pictures', () => {
        const images = new Map();
        const io = { images, requestRepaint: () => {} };
        const nodes = Array.from({ length: IMAGE_CACHE_SIZE + 50 }, (_, i) => tile(`t${i}.png`));
        paintScene(/** @type {any} */ (fake2d()), nodes, io);
        expect(images.size).toBe(IMAGE_CACHE_SIZE);
        // The first ones asked for are the ones dropped.
        expect(images.has('t0.png')).toBe(false);
        expect(images.has(`t${IMAGE_CACHE_SIZE + 49}.png`)).toBe(true);
    });

    it('drops the least recently used, not the oldest', () => {
        const images = new Map();
        const io = { images, requestRepaint: () => {} };
        const ctx = /** @type {any} */ (fake2d());
        paintScene(ctx, Array.from({ length: IMAGE_CACHE_SIZE }, (_, i) => tile(`t${i}.png`)), io);
        // t0 is drawn again, so t1 is now the least recently used.
        paintScene(ctx, [tile('t0.png'), tile('new.png')], io);
        expect(images.has('t0.png')).toBe(true);
        expect(images.has('t1.png')).toBe(false);
        expect(images.has('new.png')).toBe(true);
    });
});
