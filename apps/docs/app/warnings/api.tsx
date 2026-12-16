import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "setWarnings(on)",
    json: false,
    summary: (
      <>
        Turns warnings on or off. Warnings are on unless <code className="inline">process.env.NODE_ENV</code> is <code className="inline">"production"</code>. Each call clears the record of warnings already printed, so a spec that is still wrong warns again.
      </>
    ),
    signatures: ["setWarnings(on: boolean) → void"],
  },
  {
    name: "onWarning(listener)",
    json: false,
    summary: (
      <>
        Calls <code className="inline">listener</code> with each warning as a record, before its console line. Return <code className="inline">false</code> from the listener to skip the warning&rsquo;s console line. A listener receives no warnings while warnings are off.
      </>
    ),
    signatures: [
      "onWarning((warning) => boolean | void) → unsubscribe",
      "warning: { code, message, path?, hint, key }",
    ],
    options: [
      { name: "code", type: "WarningCode", desc: "A stable kebab-case code from the table below." },
      { name: "message", type: "string", desc: "The sentence printed after the code. The message names the option, the mark and the fix." },
      {
        name: "path",
        type: "string",
        desc: (
          <>
            The warning&rsquo;s place in the spec, from the spec&rsquo;s root: <code className="inline">marks[1].table</code>, <code className="inline">constraints[0]</code>. Elicit.js sets <code className="inline">path</code> for every warning from a spec built with <code className="inline">compile()</code>, and for a mark, guide or constraint once the chart is built.
          </>
        ),
      },
      { name: "hint", type: "string", desc: "What to do, in a few words." },
      { name: "key", type: "string", desc: "The string that identifies the warning. Each key warns once until setWarnings is called again." },
    ],
    returns: "A function that removes the listener.",
  },
];
