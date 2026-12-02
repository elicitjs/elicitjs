import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "setWarnings(on)",
    json: false,
    summary: (
      <>
        Turns warnings on or off. They are on unless <code className="inline">process.env.NODE_ENV</code> is <code className="inline">"production"</code>. Each call clears the record of warnings already printed, so a spec that is still wrong warns again.
      </>
    ),
    signatures: ["setWarnings(on: boolean) → void"],
  },
  {
    name: "onWarning(listener)",
    json: false,
    summary: (
      <>
        Calls <code className="inline">listener</code> with each warning as a record, before its console line. Return <code className="inline">false</code> from the listener to keep that line out of the console. A listener hears nothing while warnings are off.
      </>
    ),
    signatures: [
      "onWarning((warning) => boolean | void) → unsubscribe",
      "warning: { code, message, path?, hint, key }",
    ],
    options: [
      { name: "code", type: "WarningCode", desc: "A stable kebab-case code from the table below." },
      { name: "message", type: "string", desc: "The sentence printed after the code. It names the option, the mark and the fix." },
      {
        name: "path",
        type: "string",
        desc: (
          <>
            Where in the spec, from its root: <code className="inline">marks[1].table</code>, <code className="inline">constraints[0]</code>. Set when the library knows it: always for a spec from <code className="inline">compile()</code>, and for a mark, guide or constraint once the chart is built.
          </>
        ),
      },
      { name: "hint", type: "string", desc: "What to do, in a few words." },
      { name: "key", type: "string", desc: "What makes the warning distinct. A key warns once until setWarnings is called again." },
    ],
    returns: "A function that removes the listener.",
  },
];
