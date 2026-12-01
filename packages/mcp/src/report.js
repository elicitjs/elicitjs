// report.js — what a spec tool tells the model: the next step, what to fix, what to note.
//
//   Nothing to fix: <next step>.        or   Fix these, then call <tool> again:
//   Fix:                                      ✗ …
//   ✗ …
//   Noted:
//   • …
//
// Every `[elicit]` warning is a Fix: it means the spec is wrong. The exception is
// a renderer that can't draw an effect here (no WebGL or filters in jsdom).

/** Warnings about the headless renderer, not about the spec. */
const HEADLESS = /this renderer cannot/;

/**
 * @param {{ errors: string[], warnings: string[], noted?: string[], next: string, again: string }} r
 */
export function report({ errors, warnings, noted = [], next, again }) {
    const fix = [
        ...errors.map((e) => e.split('\n')[0]),
        ...warnings.filter((w) => !HEADLESS.test(w)),
    ];
    const notes = [
        ...noted,
        ...warnings.filter((w) => HEADLESS.test(w)).map((w) => `${w} (The headless check has no WebGL or filters; check_spec with render: "png" draws it in Chromium.)`),
    ];
    const lines = [fix.length ? `Fix these, then call ${again} again.` : `Nothing to fix: ${next}`];
    if (fix.length) lines.push('', 'Fix:', ...fix.map((f) => `✗ ${f}`));
    if (notes.length) lines.push('', 'Noted:', ...notes.map((n) => `• ${n}`));
    return { text: lines.join('\n'), clean: fix.length === 0 };
}
