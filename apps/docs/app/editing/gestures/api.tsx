import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "move(options)",
    json: ['edit.move'],
    summary: (
      <>
        Converts the pointer back into a value on each positional channel that the edit writes. On <code className="inline">x</code> and <code className="inline">y</code> together, <code className="inline">move</code> drags a mark in 2D. On <code className="inline">y</code> alone, <code className="inline">move</code> drags a bar&rsquo;s value.
      </>
    ),
    signatures: [
      "move({ channel, channels, mode, pick, threshold, when, guide, constrain }) → Edit",
    ],
    options: [
      {
        name: "channel",
        type: "string",
        default: "injected",
        desc: "One channel for the edit to write. An edit placed on a channel writes that channel.",
      },
      {
        name: "channels",
        type: "string[]",
        default: "—",
        desc: (
          <>
            Several channels that one drag moves together, such as <code className="inline">["x", "y"]</code>.
          </>
        ),
      },
      {
        name: "mode",
        type: "'absolute'|'relative'",
        default: "'absolute' ('relative' on a track's length)",
        desc: (
          <>
            <code className="inline">absolute</code> puts the mark&rsquo;s centre at the pointer. <code className="inline">relative</code> moves the mark by the drag distance, so the point you grabbed stays under the pointer. Use <code className="inline">relative</code> on a mark with area, such as a <code className="inline">rect</code> or a <a href="/marks/sticker">sticker</a>, where an <code className="inline">absolute</code> move jumps the mark&rsquo;s centre to the pointer at the press. A <code className="inline">relative</code> move takes only the <code className="inline">direct</code> pick. On a <a href="/marks/track">track</a>&rsquo;s <code className="inline">length</code>, <code className="inline">relative</code> is the default: the point you grab moves along the route, and the end of the bar moves by the same distance.
          </>
        ),
      },
      {
        name: "pick",
        type: "'direct'|'nearest'|'sweep'|'probe'",
        default: "'direct'",
        desc: (
          <>
            How the drag finds its mark. <code className="inline">nearest</code> takes the closest mark within <code className="inline">threshold</code> pixels of the press. An <code className="inline">absolute</code> move also takes <code className="inline">probe</code>.
          </>
        ),
      },
      {
        name: "guide",
        type: "boolean",
        default: "—",
        desc: (
          <>
            With <code className="inline">true</code>, the edit draws the constraint bounds and the snap ring during the drag.
          </>
        ),
      },
      {
        name: "when, threshold, constrain",
        type: "—",
        default: "—",
        desc: (
          <>
            The options that every edit takes; see the <a href="/editing">Editing</a> overview.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> whose <code className="inline">apply</code> returns the datum with a new value, read from the pointer, in each field that the edit writes.
      </>
    ),
  },
  {
    name: "resize(options)",
    json: ['edit.resize'],
    summary: "Converts the pointer's distance from the mark's centre into a value of the channel.",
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
            The magnitude channel, usually <code className="inline">size</code>. <code className="inline">resize</code> requires a scale that converts a pixel back into a value.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> whose <code className="inline">apply</code> returns the datum with the channel&rsquo;s field set from the pointer&rsquo;s distance to the mark&rsquo;s centre.
      </>
    ),
  },
  {
    name: "slide(options)",
    json: ['edit.slide'],
    summary: (
      <>
        Converts the pointer&rsquo;s travel along one axis into a value across the channel&rsquo;s domain. <code className="inline">slide</code> reads a straight drag where <code className="inline">resize</code> reads a radius.
      </>
    ),
    signatures: [
      "slide({ axis, increase, extent, mode, channel }) → Edit",
    ],
    options: [
      {
        name: "axis",
        type: "'x' | 'y'",
        default: "'x'",
        desc: "The pointer coordinate that sets the value.",
      },
      {
        name: "increase",
        type: "'left'|'right'|'up'|'down'",
        default: "'right' / 'up'",
        desc: (
          <>
            The direction that raises the value: <code className="inline">&apos;left&apos;</code> or <code className="inline">&apos;right&apos;</code> on axis x, <code className="inline">&apos;up&apos;</code> or <code className="inline">&apos;down&apos;</code> on axis y.
          </>
        ),
      },
      {
        name: "extent",
        type: "number",
        default: "glyph radius, else 120",
        desc: (
          <>
            The drag distance in pixels that covers the full domain. Inside a composite&rsquo;s box, <code className="inline">extent</code> defaults to the glyph&rsquo;s radius, so the drag distance grows with the glyph.
          </>
        ),
      },
      {
        name: "mode",
        type: "'absolute' | 'relative'",
        default: "'relative'",
        desc: (
          <>
            <code className="inline">relative</code> changes the value by the drag distance since the press, so the value starts at the row&rsquo;s current value. <code className="inline">absolute</code> keeps no state from the press and reads the value off the pointer&rsquo;s position on a fixed track centred on the mark. An <code className="inline">absolute</code> slide jumps the value at the press unless the mark already sits at the value&rsquo;s place on that track. A <code className="inline">relative</code> slide takes the <code className="inline">direct</code> or <code className="inline">slide</code> pick. An <code className="inline">absolute</code> slide takes <code className="inline">direct</code>, <code className="inline">nearest</code>, <code className="inline">sweep</code> or <code className="inline">probe</code>. Both modes default to <code className="inline">direct</code> and run beside the mark&rsquo;s other <code className="inline">direct</code> edits.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> whose <code className="inline">apply</code> returns the datum with the channel&rsquo;s field set from the pointer&rsquo;s position along the axis.
      </>
    ),
  },
  {
    name: "rotate(options)",
    json: ['edit.rotate'],
    summary: "Converts the pointer's angle about a pivot into a value of the channel. The channel's scale range is in degrees.",
    signatures: [
      "rotate({ pivot, fold, pick, relativeTo, channel }) → Edit",
    ],
    options: [
      {
        name: "pivot",
        type: "'plot' | 'mark'",
        default: "'plot'",
        desc: (
          <>
            The centre that the angle is measured about: <code className="inline">&apos;plot&apos;</code> for the plot&rsquo;s centre, or <code className="inline">&apos;mark&apos;</code> for the centre of the mark under the pointer.
          </>
        ),
      },
      {
        name: "fold",
        type: "boolean",
        default: "true",
        desc: (
          <>
            <code className="inline">true</code> folds the angle into the range from -90° to 90°, so opposite directions give the same value. <code className="inline">false</code> reads full-circle degrees, for a gauge or a dial.
          </>
        ),
      },
      {
        name: "pick",
        type: "'plane'|'direct'|'nearest'|'sweep'|'probe'",
        default: "'plane'",
        desc: (
          <>
            How the drag finds its row. With <code className="inline">direct</code>, a drag on a row, such as a needle&rsquo;s handle, turns that row alone. With <code className="inline">plane</code>, a drag that starts on no row turns every row. <code className="inline">rotate</code> also takes <code className="inline">nearest</code>, <code className="inline">sweep</code> and <code className="inline">probe</code>.
          </>
        ),
      },
      {
        name: "relativeTo",
        type: "string",
        default: "—",
        desc: (
          <>
            Another angular channel. With <code className="inline">relativeTo</code>, the value is the absolute angle between the pointer and the other channel&rsquo;s angle, so a drag opens a cone.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> whose <code className="inline">apply</code> sets the channel&rsquo;s field from the pointer&rsquo;s angle, through the channel&rsquo;s scale.
      </>
    ),
  },
  {
    name: "cycle(options)",
    json: ['edit.cycle'],
    summary: (
      <>
        On a click, advances the channel to the next value in the channel&rsquo;s domain, and wraps from the last value to the first. <code className="inline">cycle</code> requires a list of values: a discrete scale, or a categorical or ordinal field with a declared domain. On a continuous field with no list, <code className="inline">cycle</code> logs a warning and writes nothing.
      </>
    ),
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
            The channel to advance, usually <code className="inline">fill</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with gesture <code className="inline">click</code>, whose <code className="inline">apply</code> returns the datum with the field set to the next value in the domain.
      </>
    ),
  },
  {
    name: "toggle(options)",
    json: ['edit.toggle'],
    summary: (
      <>
        Combines <code className="inline">create</code> and <code className="inline">remove</code> in one click, as a checkbox does. A click on an empty slot mints a datum in the slot. A click on an occupied slot removes the slot&rsquo;s row.
      </>
    ),
    signatures: [
      "toggle({ channels, pick, when, stage }) → Edit",
    ],
    options: [
      {
        name: "channels",
        type: "string[]",
        default: "the mark's category channels",
        desc: (
          <>
            The channels whose values, read from the pointer, name a slot. A <code className="inline">toggle</code> on a channel reads that channel. A <code className="inline">toggle</code> in a mark&rsquo;s <code className="inline">edits</code> reads every position channel among <code className="inline">x</code>, <code className="inline">y</code>, <code className="inline">xOffset</code> and <code className="inline">yOffset</code> that the mark encodes on a band or point scale, so a click on a grouped <code className="inline">barY</code> or <code className="inline">barX</code> writes the category and the group. When the mark encodes no position channel on a band or point scale, the slot takes every position channel that the mark encodes. With one channel (<code className="inline">["x"]</code>), a click toggles an option on a scale. With two channels (<code className="inline">["x", "y"]</code>), a click toggles a cell of a grid.
          </>
        ),
      },
      {
        name: "pick",
        type: "'plane' | 'probe'",
        default: "'plane'",
        desc: (
          <>
            <code className="inline">probe</code> previews the toggle on hover, and the click commits the toggle.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> whose <code className="inline">apply</code> returns the full dataset. Add the <code className="inline">unique</code> constraint to allow one pick per row, and the <code className="inline">count</code> constraint to cap the number of picks.
      </>
    ),
  },
  {
    name: "set(options)",
    json: ['edit.set'],
    summary: (
      <>
        Writes a value into the channel&rsquo;s field, whatever the field&rsquo;s type. <code className="inline">set</code> takes the value itself in place of a pixel, so an <a href="/editing/external-controls">external control</a> drives <code className="inline">set</code>.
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
        desc: "The channel whose field the edit writes.",
      },
      {
        name: "name",
        type: "string",
        default: "—",
        desc: (
          <>
            The name that <code className="inline">chart.control(name).set(value)</code> uses to run the edit. <code className="inline">chart.control(name).accepts()</code> returns the values that the channel&rsquo;s scale accepts.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> with gesture <code className="inline">commit</code>, whose <code className="inline">apply</code> returns the datum with the field set to the value.
      </>
    ),
  },
  {
    name: "rank(options)",
    json: ['edit.rank'],
    summary: (
      <>
        Reorders rows by a drag along a rank axis. Elicit.js converts the pointer into a rank slot and shifts each row between the old slot and the new slot by one place, so every rank stays unique. On a mark with <code className="inline">motion: true</code>, the grabbed row follows the pointer and the other rows ease into place. See <a href="/widgets#ranking">Ranking</a>.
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
            The rank axis, on a <code className="inline">band</code>, <code className="inline">point</code> or quantitative scale. Place the edit on the rank channel: <code className="inline">y: {'{'} field: "rank", edit: rank() {'}'}</code>.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b> whose <code className="inline">apply</code> returns the full dataset with the shifted rows rewritten.
      </>
    ),
  },
  {
    name: "custom(fn, options)",
    json: ['edit.custom'],
    summary: (
      <>
        Builds an edit from your own function. <code className="inline">fn</code> becomes the edit&rsquo;s <code className="inline">apply</code>, and the options set the gesture that fires the edit.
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
            <code className="inline">fn</code> receives the full <b>EditContext</b> as <code className="inline">ctx</code>, with the row in <code className="inline">ctx.datum</code> and the DOM event in <code className="inline">ctx.event</code>; the Editing overview lists the other fields. Return a new datum, a full dataset, or <code className="inline">undefined</code> to change nothing. Elicit.js writes every field on the returned datum to the row.
          </>
        ),
      },
      {
        name: "options.gesture",
        type: "'drag'|'click'|…",
        default: "'drag'",
        desc: (
          <>
            The gesture that runs this edit. Elicit.js calls <code className="inline">fn</code> only for events of this gesture.
          </>
        ),
      },
      {
        name: "options.pick, when, …",
        type: "—",
        default: "—",
        desc: (
          <>
            Any of the options that every edit takes; see the <a href="/editing">Editing</a> overview.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>Edit</b>. <code className="inline">gesture</code> defaults to <code className="inline">"drag"</code>, and <code className="inline">pick</code> defaults to <code className="inline">"direct"</code>. The <a href="/editing">Editing</a> overview lists every field of <code className="inline">ctx</code> under <b>EditContext</b>.
      </>
    ),
  },
];
