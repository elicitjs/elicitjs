import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "move(options)",
    json: ['edit.move'],
    summary: "Position edit — inverts the pointer on each positional channel. On x+y a 2D move; on y alone a bar drag.",
    signatures: [
      "move({ channel, channels, mode, pick, threshold, when, guide, constrain }) → Edit",
    ],
    options: [
      {
        name: "channel",
        type: "string",
        default: "injected",
        desc: "A single channel to govern (co-located edits inject their own).",
      },
      {
        name: "channels",
        type: "string[]",
        default: "—",
        desc: (
          <>
            Multiple channels for a joint move (e.g. <code className="inline">["x","y"]</code>).
          </>
        ),
      },
      {
        name: "mode",
        type: "'absolute'|'relative'",
        default: "'absolute' ('relative' on a track's length)",
        desc: (
          <>
            <code className="inline">absolute</code> puts the mark&rsquo;s centre at the pointer.{" "}
            <code className="inline">relative</code> moves it by the drag distance instead, so the
            point you grabbed stays under the pointer — use it on anything with area, such as a{" "}
            <code className="inline">rect</code> or a <a href="/marks/sticker">sticker</a>, where an
            absolute move snaps the mark as soon as you press it. Relative mode is direct-pick.
            On a <a href="/marks/track">track</a>&rsquo;s <code className="inline">length</code> it is the
            default: the point you grab walks along the route, and the end of the bar moves as far.
          </>
        ),
      },
      {
        name: "pick",
        type: "'direct'|'nearest'|'sweep'",
        default: "'direct'",
        desc: (
          <>
            Target selection; <code className="inline">nearest</code> grabs from anywhere within <code className="inline">threshold</code>.
          </>
        ),
      },
      {
        name: "guide",
        type: "boolean",
        default: "—",
        desc: "Draw the constraint bounds + snap ring while dragging.",
      },
      {
        name: "when, threshold, constrain",
        type: "—",
        default: "—",
        desc: "Shared Edit fields (see the Editing overview).",
      },
    ],
    returns: (
      <>
        An <b>Edit</b>. <code className="inline">apply</code> returns the datum with each governed field rewritten from the pointer.
      </>
    ),
  },
  {
    name: "resize(options)",
    json: ['edit.resize'],
    summary: "Magnitude edit — the gesture radius from the mark centre inverts back to the channel value.",
    signatures: [
      "resize({ channel }) → Edit",
    ],
    options: [
      {
        name: "channel",
        type: "string",
        default: "injected",
        desc: (
          <>
            The magnitude channel, usually <code className="inline">size</code>. Its scale must be invertible.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> returning the datum with the channel field set from the pointer radius.
      </>
    ),
  },
  {
    name: "slide(options)",
    json: ['edit.slide'],
    summary: "Magnitude edit — a linear drag along one axis maps onto the channel's domain. The linear alternative to resize (radial).",
    signatures: [
      "slide({ axis, increase, extent, mode, channel }) → Edit",
    ],
    options: [
      {
        name: "axis",
        type: "'x' | 'y'",
        default: "'x'",
        desc: "Which pointer coordinate drives the value.",
      },
      {
        name: "increase",
        type: "'left'|'right'|'up'|'down'",
        default: "'right' / 'up'",
        desc: "The direction that raises the value (left/right for axis x, up/down for axis y).",
      },
      {
        name: "extent",
        type: "number",
        default: "glyph radius, else 120",
        desc: "Drag distance that sweeps the full domain. Inside a composite's local box it defaults to the glyph's radius, so the gesture scales with the glyph.",
      },
      {
        name: "mode",
        type: "'absolute' | 'relative'",
        default: "'relative'",
        desc: (
          <>
            <code className="inline">relative</code> — the value moves by the drag delta from the grab, so there is no jump. <code className="inline">absolute</code> — the value is read off the pointer's position on a fixed track centred on the mark; stateless, but it teleports unless the handle already sits at its value's place on that track. Both are direct-pick and coexist with a mark's other direct edits.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> returning the datum with the channel field set from the pointer's position along the axis.
      </>
    ),
  },
  {
    name: "rotate(options)",
    json: ['edit.rotate'],
    summary: "Angle edit — the pointer's angle about a pivot inverts back to the channel value (the scale's range is in degrees).",
    signatures: [
      "rotate({ pivot, fold, pick, relativeTo, channel }) → Edit",
    ],
    options: [
      {
        name: "pivot",
        type: "'plot' | 'mark'",
        default: "'plot'",
        desc: "The centre the angle is measured about — the plot, or the hit mark.",
      },
      {
        name: "fold",
        type: "boolean",
        default: "true",
        desc: (
          <>
            <code className="inline">true</code> folds into a direction-agnostic cone; <code className="inline">false</code> uses full-circle degrees (a gauge/dial).
          </>
        ),
      },
      {
        name: "pick",
        type: "'plane' | 'direct'",
        default: "'plane'",
        desc: (
          <>
            How the gesture finds its row. A gesture on a row turns that row alone (<code className="inline">direct</code>, a needle handle); a <code className="inline">plane</code> drag with no row turns every row.
          </>
        ),
      },
      {
        name: "relativeTo",
        type: "string",
        default: "—",
        desc: "Measure the absolute angular distance from another angular channel (the “open the cone” gesture).",
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with the channel field set from the pointer angle through the channel's scale.
      </>
    ),
  },
  {
    name: "cycle(options)",
    json: ['edit.cycle'],
    summary: "Discrete edit — a click advances the channel to the next value in its domain. Needs a stable ordinal domain.",
    signatures: [
      "cycle({ channel }) → Edit",
    ],
    options: [
      {
        name: "channel",
        type: "string",
        default: "injected",
        desc: (
          <>
            The ordinal channel to advance, usually <code className="inline">fill</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> (gesture <code className="inline">click</code>) returning the datum with the field stepped to the next domain entry.
      </>
    ),
  },
  {
    name: "toggle(options)",
    json: ['edit.toggle'],
    summary: (
      <>
        Slot edit — <code className="inline">create</code> and <code className="inline">remove</code> folded into the one gesture a checkbox has. Click an empty slot to mint a datum there; click an occupied one to take it back.
      </>
    ),
    signatures: [
      "toggle({ channels, pick, when, stage }) → Edit",
    ],
    options: [
      {
        name: "channels",
        type: "string[]",
        default: "injected",
        desc: (
          <>
            The channels whose inverted values name a slot. One (<code className="inline">["x"]</code>) toggles an option on a scale; two (<code className="inline">["x","y"]</code>) toggle a cell of a grid.
          </>
        ),
      },
      {
        name: "pick",
        type: "'plane' | 'probe'",
        default: "'plane'",
        desc: (
          <>
            <code className="inline">probe</code> previews the toggle on hover before the click commits it.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> returning the full dataset. Pairs with <code className="inline">unique</code> for one pick per row and <code className="inline">count</code> for a cap.
      </>
    ),
  },
  {
    name: "set(options)",
    json: ['edit.set'],
    summary: (
      <>
        Value edit — write a value straight into the channel&rsquo;s field, whatever its type. Its input is the value itself, not a pixel, so it is the edit an <a href="/editing/external-controls">external control</a> drives.
      </>
    ),
    signatures: [
      "set({ channel, channels, name, when, stage }) → Edit",
    ],
    options: [
      {
        name: "channel / channels",
        type: "string / string[]",
        default: "injected",
        desc: "Which channel's field to write.",
      },
      {
        name: "name",
        type: "string",
        default: "—",
        desc: (
          <>
            Address it from outside with <code className="inline">chart.control(name).set(value)</code>. <code className="inline">accepts()</code> reports what the channel&rsquo;s scale allows.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> (gesture <code className="inline">commit</code>) returning the datum with that field set.
      </>
    ),
  },
  {
    name: "rank(options)",
    json: ['edit.rank'],
    summary: (
      <>
        Reorder by dragging along a rank axis. The pointer inverts to a rank slot, and the rows between the old slot and the new one <b>shift</b> by one place, so ranks stay unique. On a mark with <code className="inline">motion: true</code> the grabbed row follows the pointer and the others ease into place. See <a href="/widgets#ranking">Ranking</a>.
      </>
    ),
    signatures: [
      "rank({ channel, channels, when, stage }) → Edit",
    ],
    options: [
      {
        name: "channel / channels",
        type: "string / string[]",
        default: "injected",
        desc: (
          <>
            The rank axis — a band, point or quantitative scale. Place it on that channel: <code className="inline">y: {'{'} field: "rank", edit: rank() {'}'}</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> returning the full dataset, with the shifted rows rewritten.
      </>
    ),
  },
  {
    name: "custom(fn, options)",
    json: ['edit.custom'],
    summary: (
      <>
        An arbitrary edit. <code className="inline">fn</code> becomes the edit&rsquo;s <code className="inline">apply</code>; the descriptor still declares which gesture fires it.
      </>
    ),
    signatures: [
      "custom((ctx) => datum | data[] | undefined, options?) → Edit",
    ],
    options: [
      {
        name: "fn",
        type: "(ctx) => …",
        default: "—",
        desc: (
          <>
            <code className="inline">datum</code> is <code className="inline">ctx.datum</code>, <code className="inline">event</code> is the raw DOM event (<code className="inline">ctx.event</code>), <code className="inline">ctx</code> is the full <b>EditContext</b> (see Editing overview). Return a new datum, a full dataset, or <code className="inline">undefined</code> to no-op — whatever fields you put on the datum become data.
          </>
        ),
      },
      {
        name: "options.gesture",
        type: "'drag'|'click'|…",
        default: "'drag'",
        desc: (
          <>
            Which gesture runs this edit. The engine matches <code className="inline">event.type</code> to this; <code className="inline">fn</code> itself does not choose the gesture.
          </>
        ),
      },
      {
        name: "options.pick, when, …",
        type: "—",
        default: "—",
        desc: "Any shared Edit fields (see the Editing overview).",
      },
    ],
    returns: (
      <>
        An <b>Edit</b>. Default <code className="inline">gesture: "drag"</code>, <code className="inline">pick: "direct"</code>. Full <code className="inline">ctx</code> field list lives on the Editing overview under <b>EditContext</b>.
      </>
    ),
  },
];
