// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { wrapText, measureBlock } from '../src/core/measure.ts';

describe('wrapText and measureBlock caching', () => {
    it('returns identical results across repeated calls and isolates caller mutations of wrapText', () => {
        const opts = { maxWidth: 60, fontSize: 13, fontFamily: 'sans-serif' };
        const text = 'AI governance and public trust in society';
        const first = wrapText(text, opts);
        expect(first.length).toBeGreaterThan(1);
        const snapshot = [...first];
        first.push('mutated');

        const second = wrapText(text, opts);
        expect(second).toEqual(snapshot);

        const b1 = measureBlock(text, opts);
        const b2 = measureBlock(text, opts);
        expect(b1.lines).toEqual(snapshot);
        expect(b2).toEqual(b1);

        // Different lineHeight reuses the cached wrap/width with the new line step.
        const b3 = measureBlock(text, { ...opts, lineHeight: 24 });
        expect(b3.lines).toEqual(snapshot);
        expect(b3.width).toBe(b1.width);
        expect(b3.height).toBe(snapshot.length * 24);
    });
});
