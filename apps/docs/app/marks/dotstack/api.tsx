import type { ApiEntry } from '../../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "dotStack(options) · dotStackY(options) · dotStackX(options)",
    json: ['plot.dotStack', 'plot.dotStackY', 'plot.dotStackX'],
    summary: (
      <>
        Import <code className="inline">plot</code> from <code className="inline">elicitjs</code>. The category axis takes a band or point scale over the discrete slots. <code className="inline">dotStackY</code> stacks the tokens upward, with the slots on x. <code className="inline">dotStackX</code> stacks the tokens rightward, with the slots on y. A bare <code className="inline">dotStack</code> reads the direction from its channels: the slot channel&rsquo;s axis holds the categories, and the tokens stack along the other axis.
      </>
    ),
    signatures: [
      "dotStack({ channels, orientation, size, gap, ghost, label, edits, id }) → Mark",
    ],
    options: [
      {
        name: "channels",
        type: "object",
        default: "{}",
        desc: (
          <>
            One category channel, on a band or point axis. The field&rsquo;s <code className="inline">domain</code> lists the slots. Without a declared domain, the slots follow the distinct values in the data.
          </>
        ),
      },
      {
        name: "image",
        type: "string | (d) => string | ChannelSpec",
        default: "—",
        desc: (
          <>
            The shape's background image: a URL painted inside each shape in place of the fill. Takes <code className="inline">fit</code>, <code className="inline">position</code> and <code className="inline">repeat</code> as channel params, as in CSS. See <a href="/marks/image#settings">Image</a>.
          </>
        ),
      },
      {
        name: "orientation",
        type: "'vertical' | 'horizontal'",
        default: "from the channel map",
        desc: (
          <>
            Sets the direction the tokens stack. <code className="inline">dotStackY</code> and <code className="inline">dotStackX</code> fix the direction. Otherwise the direction follows the slot channel you bind, as on <code className="inline">bar</code> and <code className="inline">waffle</code>.
          </>
        ),
      },
      {
        name: "size",
        type: "number",
        default: "7",
        desc: (
          <>
            Sets the token radius in px. Each token takes <code className="inline">2·size + gap</code> px along the stack, so <code className="inline">size</code> takes one constant for every token. A field or a function on <code className="inline">size</code> triggers a warning, and the tokens draw at 7 px.
          </>
        ),
      },
      {
        name: "gap",
        type: "number",
        default: "2",
        desc: "Sets the gap between stacked tokens, in px, along the stack direction.",
      },
      {
        name: "ghost",
        type: "boolean",
        default: "true",
        desc: "Draws a faint open ring at the next free position in each slot, to show where a click drops a token.",
      },
      {
        name: "label",
        type: "boolean",
        default: "false",
        desc: "Draws each slot's count past the end of the slot's column.",
      },
    ],
    channels: [
      {
        name: "x / y",
        type: "band | point",
        desc: "Encode the slot. The other axis counts the stacked tokens.",
      },
    ],
    returns: (
      <>
        A <b>mark</b> that draws one <code className="inline">circle</code> per token, plus the ghost rings and the count labels when <code className="inline">ghost</code> and <code className="inline">label</code> are on.
      </>
    ),
  },
];
