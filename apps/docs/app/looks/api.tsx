import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "looks (on Elicit) · experimental",
    json: ['looks.rough', 'looks.sketch', 'looks.cartoon', 'looks.halftone', 'looks.custom'],
    summary: (
      <>
        Import <code className="inline">looks</code> from <code className="inline">elicitjs</code> and list the looks in the chart&rsquo;s <code className="inline">looks: [...]</code>. A look changes how Elicit.js draws the chart, and leaves the data, the scales and the gestures as they are. <code className="inline">rough</code> draws in both renderers. <code className="inline">sketch</code>, <code className="inline">cartoon</code>, <code className="inline">halftone</code> and <code className="inline">custom</code> run as shaders and require <code className="inline">CanvasRenderer</code>.
      </>
    ),
    signatures: [
      "looks.rough({ scope?, roughness?, fill?, seed? }) → Look",
      "looks.sketch({ scope?, amount?, grain?, seed? }) → Look",
      "looks.cartoon({ scope?, levels?, outline?, ink? }) → Look",
      "looks.halftone({ scope?, size?, angle? }) → Look",
      "looks.custom(fragment, { scope?, uniforms?, seed? }) → Look",
    ],
    options: [
      {
        name: "scope",
        type: "'marks' | 'frame'",
        default: "'marks'",
        desc: <><code className="inline">'marks'</code> covers the marks that draw data, and <code className="inline">'frame'</code> covers the whole chart.</>,
      },
      {
        name: "rough.roughness",
        type: "number",
        default: "1",
        desc: <>How far the lines stray, from 0 to 3. <code className="inline">0</code> draws true lines.</>,
      },
      {
        name: "rough.fill",
        type: "'hachure' | 'solid'",
        default: "'hachure'",
        desc: <><code className="inline">'hachure'</code> hatches a mark&rsquo;s fill with lines, and <code className="inline">'solid'</code> fills the mark with colour.</>,
      },
      {
        name: "rough.seed / sketch.seed / custom.seed",
        type: "number",
        default: "1",
        desc: (
          <>
            Sets the randomness of the look, so the same seed draws the same chart. A custom shader reads the seed as <code className="inline">u_seed</code>.
          </>
        ),
      },
      {
        name: "sketch.amount",
        type: "number",
        default: "1.2",
        desc: "How far the lines wobble, from 0 to 2.",
      },
      {
        name: "sketch.grain",
        type: "number",
        default: "0.25",
        desc: "The strength of the pencil grain, from 0 to 1.",
      },
      {
        name: "cartoon.levels",
        type: "number",
        default: "4",
        desc: "The number of colour steps per colour channel, from 2 to 16.",
      },
      {
        name: "cartoon.outline",
        type: "number",
        default: "1",
        desc: "The strength of the ink line, from 0 to 1.",
      },
      {
        name: "cartoon.ink",
        type: "string",
        default: "near-black",
        desc: "The ink line's colour.",
      },
      {
        name: "halftone.size",
        type: "number",
        default: "5",
        desc: "The distance between dots in px, from 2 to 40.",
      },
      {
        name: "halftone.angle",
        type: "number",
        default: "30",
        desc: "The angle of the dot screen, in degrees.",
      },
      {
        name: "custom fragment",
        type: "string",
        default: "—",
        desc: (
          <>
            GLSL ES 1.00 source that defines <code className="inline">vec4 look(vec2 uv)</code>.
          </>
        ),
      },
      {
        name: "custom.uniforms",
        type: "{ [name]: number | number[] }",
        default: "—",
        desc: (
          <>
            Numbers that the fragment reads by name. A number arrives as a <code className="inline">float</code>, and two to four numbers arrive as a <code className="inline">vec2</code>, <code className="inline">vec3</code> or <code className="inline">vec4</code>.
          </>
        ),
      },
    ],
  },
];
