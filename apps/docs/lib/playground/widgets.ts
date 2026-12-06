/**
 * In-editor controls: a swatch beside each colour that opens a picker, and
 * Alt-drag on a number to scrub it.
 */
import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';

const HEX = /^"(#(?:[0-9a-f]{3}|[0-9a-f]{6}))"$/i;

/** `#abc` -> `#aabbcc`, which `<input type="color">` needs. */
const long = (hex: string) =>
  hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`.toLowerCase() : hex.toLowerCase();

class Swatch extends WidgetType {
  constructor(readonly color: string, readonly at: number) {
    super();
  }
  eq(other: Swatch) {
    return other.color === this.color && other.at === this.at;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('span');
    wrap.className = 'sp-swatch';
    wrap.style.background = this.color;
    wrap.title = 'Pick a colour';
    const input = document.createElement('input');
    input.type = 'color';
    input.value = long(this.color);
    input.tabIndex = -1;
    input.addEventListener('input', () => {
      // Find the string again: the text may have moved since this was drawn.
      const pos = view.posAtDOM(wrap);
      const tree = syntaxTree(view.state);
      const node = tree.resolveInner(pos + 1, 1);
      if (node.name !== 'String') return;
      view.dispatch({ changes: { from: node.from, to: node.to, insert: JSON.stringify(input.value) }, userEvent: 'input.color' });
    });
    wrap.append(input);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

function swatches(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter: (node) => {
        if (node.name !== 'String') return;
        const m = view.state.sliceDoc(node.from, node.to).match(HEX);
        if (m) builder.add(node.from, node.from, Decoration.widget({ widget: new Swatch(m[1], node.from), side: -1 }));
      },
    });
  }
  return builder.finish();
}

export const colorSwatches = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = swatches(view);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged) this.decorations = swatches(u.view);
    }
  },
  { decorations: (v) => v.decorations }
);

/** Alt-drag a number to change it: 1 per 4px for integers, finer for decimals. */
export const numberScrub = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (!event.altKey || event.button !== 0) return false;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos == null) return false;
    const node = syntaxTree(view.state).resolveInner(pos, 1);
    const target = node.name === 'Number' ? node : syntaxTree(view.state).resolveInner(pos, -1);
    if (target.name !== 'Number') return false;
    event.preventDefault();
    const raw = view.state.sliceDoc(target.from, target.to);
    const start = Number(raw);
    const decimals = (raw.split('.')[1] ?? '').length;
    const step = decimals ? 10 ** -decimals : Math.abs(start) >= 200 ? 5 : 1;
    const from = target.from;
    let to = target.to;
    const x0 = event.clientX;
    document.body.classList.add('sp-scrubbing');
    const move = (e: MouseEvent) => {
      const delta = Math.round((e.clientX - x0) / 4) * step;
      const next = (start + delta).toFixed(decimals);
      view.dispatch({ changes: { from, to, insert: next }, userEvent: 'input.scrub' });
      to = from + next.length;
    };
    const up = () => {
      document.body.classList.remove('sp-scrubbing');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return true;
  },
});
