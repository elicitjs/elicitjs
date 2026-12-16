import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "face(options)",
    json: ['plot.face'],
    summary: (
      <>
        Draws each row as a face. Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">face()</code> returns a <a href="/marks/composite#box">composite in box mode</a>: a <code className="inline">point</code> head, two <code className="inline">ellipse</code> eyes, two <code className="inline">tickY</code> brows and a <code className="inline">curveY</code> mouth, each placed in the face&rsquo;s box. Each feature is a separate drag target, and each parameter takes the ordinary edits. The <code className="inline">x</code> and <code className="inline">y</code> channels place the face&rsquo;s centre. Without <code className="inline">x</code> and <code className="inline">y</code>, the face sits at the centre of the plot.
      </>
    ),
    signatures: [
      "face({ channels, size, ink, edits, id }) → Mark[]",
    ],
    options: [
      {
        name: "channels",
        type: "FaceChannels",
        default: "emotion preset",
        desc: (
          <>
            The six face parameters are channels. Give a parameter a field and an edit, as in <code className="inline">mouthCurve: {'{'} field: 'joy', edit: slide({'{'} axis: 'y' {'}'}) {'}'}</code>, or a constant with <code className="inline">{'{'} value: 0.8 {'}'}</code>, a fraction of the parameter&rsquo;s travel from 0 to 1. A parameter left out stays at its neutral value. When <code className="inline">channels</code> sets none of the six, <code className="inline">face()</code> applies the emotion preset: <code className="inline">mouthCurve</code> encodes <code className="inline">valence</code> and <code className="inline">eyeScale</code> encodes <code className="inline">arousal</code>, without edits. Setting any one parameter replaces the preset.
          </>
        ),
      },
      {
        name: "size",
        type: "number | ChannelSpec",
        default: "half a band slot, else min(w,h)·0.35",
        desc: (
          <>
            Sets the box&rsquo;s half-size and the head&rsquo;s radius, so every feature scales with <code className="inline">size</code>. Set <code className="inline">size</code> when you draw many faces, so neighbouring faces stay apart.
          </>
        ),
      },
      {
        name: "ink",
        type: "string",
        default: "'#1f2937'",
        desc: "The colour of the eyes, brows and mouth.",
      },
      {
        name: "channels.x / .y",
        type: "ChannelSpec",
        default: "—",
        desc: (
          <>
            Place the face&rsquo;s centre in the plot, for a row of faces or a scatter in emotion space. An edit on <code className="inline">x</code> or <code className="inline">y</code> goes on the box, which covers the whole face, so <code className="inline">move()</code> picks the face up from anywhere on the face.
          </>
        ),
      },
      {
        name: "fill, stroke",
        type: "style",
        default: "'#FFD666' / '#B7791F'",
        desc: "The head's fill and outline colours.",
      },
      {
        name: "edits",
        type: "Edit[]",
        default: "—",
        desc: (
          <>
            Mark-level edits. <code className="inline">face()</code> puts mark-level edits on the box, which covers the whole face, so an edit such as <code className="inline">create</code> fires once per gesture.
          </>
        ),
      },
    ],
    channels: [
      {
        name: "mouthCurve",
        type: "→ mouth curvature",
        desc: (
          <>
            Bends the mouth from a deep frown ∩ at the low end of the domain to a deep smile ∪ at the high end. Suggested edit: <code className="inline">slide({'{'} axis: 'y', increase: 'up' {'}'})</code>. The emotion preset encodes <code className="inline">valence</code> on <code className="inline">mouthCurve</code>.
          </>
        ),
      },
      {
        name: "mouthAsym",
        type: "→ mouth angle",
        desc: (
          <>
            Tilts the mouth from centred into a smirk, by up to 20° either way. Suggested edit: <code className="inline">rotate({'{'} pivot: 'mark', pick: 'direct' {'}'})</code>.
          </>
        ),
      },
      {
        name: "eyeScale",
        type: "→ eye rx",
        desc: (
          <>
            Sets each eye&rsquo;s horizontal radius, from pinpricks at the low end to wide eyes at the high end. Suggested edit: <code className="inline">slide({'{'} axis: 'x', increase: 'right' {'}'})</code>. The emotion preset encodes <code className="inline">arousal</code> on <code className="inline">eyeScale</code>.
          </>
        ),
      },
      {
        name: "eyeSquint",
        type: "→ eye ry",
        desc: (
          <>
            Sets each eye&rsquo;s vertical radius, from round at the low end to flat at the high end. Suggested edit: <code className="inline">slide({'{'} axis: 'y', increase: 'down' {'}'})</code>. When <code className="inline">eyeSquint</code> is left out, each eye&rsquo;s vertical radius follows <code className="inline">eyeScale</code>, so the eyes stay round as they widen.
          </>
        ),
      },
      {
        name: "browHeight",
        type: "→ brow y",
        desc: (
          <>
            Raises the brows, from low over the eyes at the low end to high at the high end. Suggested edit: <code className="inline">slide({'{'} axis: 'y', increase: 'up' {'}'})</code>.
          </>
        ),
      },
      {
        name: "browTilt",
        type: "→ brow angle",
        desc: (
          <>
            Tilts each brow about the brow&rsquo;s midpoint, from sad, with the outer ends down, at the low end to angry, with the inner ends down, at the high end. The two brows tilt in mirror image, by up to 45°. Suggested edit: <code className="inline">slide({'{'} axis: 'x', increase: 'right' {'}'})</code>. A <code className="inline">rotate</code> about the brow&rsquo;s midpoint sweeps the whole range in a few pixels, because every point on a brow lies close to the midpoint.
          </>
        ),
      },
      {
        name: "x, y",
        type: "→ box x, y",
        desc: (
          <>
            Place the face&rsquo;s centre. Without <code className="inline">x</code> and <code className="inline">y</code>, the face sits at the centre of the plot. <code className="inline">move()</code> on either channel picks up the whole face.
          </>
        ),
      },
      {
        name: "size",
        type: "→ box size",
        desc: (
          <>
            Sets the box&rsquo;s half-size, which the head draws as its radius. <code className="inline">resize()</code> on <code className="inline">size</code> scales the whole face.
          </>
        ),
      },
    ],
    returns: (
      <>
        An <b>array of marks</b>, which <code className="inline">Elicit</code> flattens. The composite&rsquo;s <b>box</b> comes first and draws one invisible circle per row, so <code className="inline">move()</code> or <code className="inline">resize()</code> on <code className="inline">x</code>, <code className="inline">y</code> or <code className="inline">size</code> picks up the whole face. The head, eyes, brows and mouth follow.
      </>
    ),
  },
];
