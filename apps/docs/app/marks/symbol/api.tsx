import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "channels.symbol",
    summary: (
      <>
        An ordinal scale assigns each category a glyph. <code className="inline">point</code>, <code className="inline">dotStack</code>, <code className="inline">waffle</code> and <code className="inline">shape</code> draw the channel. Set the glyphs with <code className="inline">scale: {'{'} range: [...] {'}'}</code> or a named <code className="inline">scale: {'{'} scheme: 'faces' {'}'}</code>. The channel has no position, so a drag cannot convert the pointer into a glyph. Change the category with <code className="inline">cycle()</code>, <code className="inline">edit.legend.category()</code> or <code className="inline">create()</code>.
      </>
    ),
    signatures: [
      "symbol: { field, scale: { range | scheme }, edit? }",
    ],
    options: [
      {
        name: "scale.range",
        type: "string[]",
        default: "unicode shapes",
        desc: "The glyphs, assigned in domain order. Defaults to ●■▲◆★✚▼◀▶⬟.",
      },
      {
        name: "scale.scheme",
        type: "string",
        default: "—",
        desc: "A named set of glyphs: 'faces', 'faces5', 'hearts', 'weather', 'arrows' or 'shapes'. Each set runs from low to high, to match a sorted ordinal domain.",
      },
      {
        name: "size",
        type: "number",
        default: "mark default",
        desc: "The mark's radius sets the glyph's extent in px, so a glyph point and a circle point of one size take the same room.",
      },
    ],
    channels: [
      {
        name: "symbol",
        type: "ordinal",
        desc: (
          <>
            Assigns each value of the field a glyph. The range takes an array of glyphs, such as <code className="inline">scale: {'{'} range: ["😢","😐","😊"] {'}'}</code>, or a scheme.
          </>
        ),
      },
    ],
    returns: "No mark. The channel changes how the mark that holds the channel draws each row.",
  },
];
