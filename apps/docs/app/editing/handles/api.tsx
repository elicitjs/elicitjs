import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: 'handles',
    summary: (
      <>
        The handle options of the marks that draw grips on continuous geometry: <a href="/marks/line">line</a>, <a href="/marks/area">area</a>, <a href="/marks/arc">arc</a>, <a href="/marks/bar">bar</a>, <code className="inline">link</code>, <a href="/marks/trend">trend</a>, <code className="inline">trendBand</code>, <code className="inline">geoLine</code> and <code className="inline">geoPolygon</code>. Every one of these marks reads the options the same way.
      </>
    ),
    options: [
      {
        name: 'handles',
        type: 'boolean | "hit"',
        default: 'true with an edit',
        desc: 'When handles is unset, the mark draws a handle where an edit reaches the row. true always draws the handles, as ink on a mark with no edit. "hit" keeps a transparent grab target and draws no circle. false draws no handle and leaves nothing to grab, so a sweep, nearest or draw edit on the mark has no target, and Elicit.js warns.',
      },
      {
        name: 'handleSize',
        type: 'number',
        default: '5',
        desc: 'The radius of the grip and of its grab target, in px.',
      },
      {
        name: 'handleColor',
        type: 'string',
        default: "series colour · theme.handle",
        desc: "The grip's fill. On line, a grip takes the row's fill when the mark encodes fill, and otherwise the row's stroke, so each series' grips match the series' line. On area, a grip takes the row's stroke, and otherwise the row's fill. trend fills its grips with the trend's own fill, and other marks use theme.handle. theme.handleStroke colours the ring. handleColor replaces every one of these fills.",
      },
    ],
    returns: (
      <>
        On a mark with an edit, Elicit.js draws a grip only on the rows that an edit active in the current stage reaches, and draws no grip on a locked row. A mark with no edit draws grips only with <code className="inline">handles: true</code>, as ink.
      </>
    ),
  },
  {
    name: 'moveSpan(options)',
    json: ['edit.moveSpan'],
    summary: 'Moves both ends of a span together, so the span keeps its width.',
    signature: 'moveSpan({ channels, when, stage }) → Edit',
    options: [
      {
        name: 'channels',
        type: '[string, string]',
        default: '—',
        desc: 'The span pair that the edit moves, such as ["x1", "x2"] or ["y1", "y2"]. Name both channels: without channels, moveSpan() writes nothing and logs a warning.',
      },
    ],
  },
  {
    name: 'brushSpan(options)',
    json: ['edit.brushSpan'],
    summary: (
      <>
        Resizes or moves a span, as on a Gantt bar. A grab near one end moves that end alone, and a grab on the body moves both ends. <code className="inline">brushSpan</code> picks the zone once, when the drag starts.
      </>
    ),
    signature: 'brushSpan({ channels, edgeInset, guide, when }) → Edit',
    options: [
      {
        name: 'channels',
        type: '[string, string]',
        default: 'injected',
        desc: 'The span pair that the edit writes, such as ["x1", "x2"] or ["y1", "y2"]. With no channels, brushSpan takes the mark’s own span pair.',
      },
      {
        name: 'edgeInset',
        type: 'number',
        default: '8',
        desc: 'The width in px of the zone at each end. A grab inside the zone moves that end, and a grab outside it moves the whole span.',
      },
      {
        name: 'pick',
        type: '—',
        default: "'brush'",
        desc: "Fixed to 'brush'. brushSpan reads a zone that only the brush driver sets, so brushSpan warns and keeps 'brush' when you pass another pick.",
      },
    ],
    returns: (
      <>
        An <b>Edit</b>. During the drag, one end may pass the other. <code className="inline">brushSpan</code> puts the pair back in order once, when you release.
      </>
    ),
  },
  {
    name: 'brushRect(options)',
    json: ['edit.brushRect'],
    summary: "Resizes or moves a rect in two dimensions. A grab on an edge resizes one side, a grab on a corner resizes two sides, and a grab on the body moves the whole rect. resize and move choose which zones respond.",
    signature: 'brushRect({ resize, move, edgeInset, when }) → Edit',
    options: [
      {
        name: 'resize',
        type: "'both' | 'x' | 'y' | 'none'",
        default: "'both'",
        desc: "The axes whose edges and corners resize the rect. 'none' turns resizing off, so a drag only moves the rect.",
      },
      {
        name: 'move',
        type: 'boolean',
        default: 'true',
        desc: 'Whether a drag on the body moves the whole rect. false makes brushRect resize only.',
      },
      {
        name: 'edgeInset',
        type: 'number',
        default: '8',
        desc: 'The width in px of the zone along each edge.',
      },
      {
        name: 'channels',
        type: 'string[]',
        default: "['x1','x2','y1','y2']",
        desc: 'The two endpoint pairs that the edit writes.',
      },
    ],
    returns: (
      <>
        An <b>Edit</b>. When <code className="inline">move</code> is on, a grab in a zone that <code className="inline">resize</code> turns off moves the body instead. <code className="inline">resize: 'x'</code> therefore resizes like <code className="inline">brushSpan</code> on <code className="inline">x1</code> and <code className="inline">x2</code>, and a body drag moves the rect on both axes.
      </>
    ),
  },
  {
    name: 'edit.stack.edge(options)',
    json: ['edit.stack.edge'],
    summary: 'Drag an interior boundary to move value between the two segments on either side of the boundary. One segment grows by the amount the other loses, so the group total stays the same.',
    signature: 'edit.stack.edge(options?) → Edit',
    options: [
      {
        name: '—',
        type: 'EditOptions',
        default: '—',
        desc: 'The universal edit options. You grab the boundary handle itself, so stack.edge reads no threshold and draws no guide.',
      },
    ],
  },
];
