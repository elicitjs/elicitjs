/**
 * A brief highlight over text a helper inserted, so the eye finds it.
 */
import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';

export const flashRange = StateEffect.define<{ from: number; to: number } | null>();

const mark = Decoration.mark({ class: 'sp-flash-range' });

export const flashField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (!e.is(flashRange)) continue;
      next = e.value && e.value.to > e.value.from ? Decoration.set([mark.range(e.value.from, e.value.to)]) : Decoration.none;
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Clear the highlight once its animation has run. */
export function clearFlashLater(view: EditorView, ms = 1400) {
  window.setTimeout(() => {
    if (view.state.field(flashField, false)?.size) view.dispatch({ effects: flashRange.of(null) });
  }, ms);
}
