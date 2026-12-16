import type { ApiEntry } from '../../../lib/types';

const settings = [
  {
    name: "fit",
    type: "'cover' | 'contain' | 'fill' | 'none' | 'scale-down'",
    default: "'cover' on image · 'contain' on src",
    desc: (
      <>
        Sizes the picture in its box, as CSS <code className="inline">object-fit</code> does.
      </>
    ),
  },
  {
    name: "position",
    type: "string",
    default: "'center'",
    desc: (
      <>
        Places the picture in its box, as CSS <code className="inline">object-position</code> does. Takes keywords (<code className="inline">'top'</code>, <code className="inline">'bottom left'</code>) and percentages (<code className="inline">'25% 75%'</code>).
      </>
    ),
  },
];

export const api: ApiEntry[] = [
  {
    name: "image(options)",
    json: ['plot.image'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. <code className="inline">image</code> draws one picture per row, as an <code className="inline">{'<img>'}</code> does, centred at <code className="inline">x</code> and <code className="inline">y</code> in a square of side <code className="inline">2 * size</code>.
      </>
    ),
    signatures: [
      "image({ src, channels, edits, id }) → Mark",
      "image({ channels: { x, y, src: { field: \"photo\", fit: \"cover\", position: \"top\" } } })",
    ],
    options: [
      {
        name: "channels",
        type: "Channels",
        default: "{}",
        desc: (
          <>
            The channel map: <code className="inline">x</code>, <code className="inline">y</code>, <code className="inline">src</code>, <code className="inline">size</code>, <code className="inline">angle</code> and the standard style channels.
          </>
        ),
      },
      {
        name: "src",
        type: "string | (d) => string",
        default: "—",
        desc: (
          <>
            The picture&rsquo;s URL for every row. Sets <code className="inline">{'channels.src = { value }'}</code>.
          </>
        ),
      },
      {
        name: "size",
        type: "number | ChannelSpec",
        default: "16",
        desc: "Half the square's side, in px.",
      },
      {
        name: "stroke, opacity, …",
        type: "style",
        default: "—",
        desc: "A stroke outlines the square, and opacity fades the picture.",
      },
    ],
    channels: [
      { name: "x, y", type: "linear | band | point", desc: "The picture's centre. On an axis without a channel, the picture sits at the centre of the plot." },
      {
        name: "src",
        type: "raw",
        desc: (
          <>
            The picture&rsquo;s URL: a column of URLs (<code className="inline">{'{ field }'}</code>), one URL (<code className="inline">{'{ value }'}</code>) or a function of the row (<code className="inline">{'{ fn }'}</code>). Elicit.js reads the URL as written, without a scale. Takes <code className="inline">fit</code>, which defaults to <code className="inline">'contain'</code>, and <code className="inline">position</code> as params.
          </>
        ),
      },
      { name: "angle", type: "linear", desc: "The rotation about the centre, in degrees counter-clockwise from east." },
    ],
    returns: <>A <b>mark</b> that draws one picture for each row with a URL.</>,
  },
  {
    name: "image channel (on marks)",
    json: ['mark'],
    summary: (
      <>
        Sets a shape&rsquo;s background image. <code className="inline">bar</code>, <code className="inline">rect</code>, <code className="inline">area</code>, <code className="inline">point</code>, <code className="inline">ellipse</code>, <code className="inline">shape</code>, <code className="inline">waffle</code> and <code className="inline">dotStack</code> paint the picture inside each shape in place of the fill. The settings are params of the channel.
      </>
    ),
    signatures: [
      "barY({ image: \"photo.jpg\", channels })",
      "barY({ channels: { x, y, image: { value: \"icon.svg\", fit: \"contain\", position: \"bottom\", repeat: \"repeat-y\" } } })",
    ],
    options: [
      {
        name: "image",
        type: "string | (d) => string",
        default: "—",
        desc: (
          <>
            The picture&rsquo;s URL. Sets <code className="inline">{'channels.image = { value }'}</code>.
          </>
        ),
      },
      ...settings,
      {
        name: "repeat",
        type: "'no-repeat' | 'repeat' | 'repeat-x' | 'repeat-y'",
        default: "'no-repeat'",
        desc: (
          <>
            Repeats the picture from where <code className="inline">position</code> puts the picture, as CSS <code className="inline">background-repeat</code> does.
          </>
        ),
      },
    ],
  },
];
