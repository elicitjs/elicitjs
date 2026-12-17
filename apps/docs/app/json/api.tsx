import type { ApiEntry } from '../../lib/types';

export const api: ApiEntry[] = [
  {
    name: "compile(json, options?)",
    json: false,
    summary: (
      <>
        Converts a JSON spec into the spec that <code className="inline">Elicit()</code>, <code className="inline">Elicit.charts()</code>, <code className="inline">Elicit.dataset()</code> or <code className="inline">ds.chart()</code> takes. <code className="inline">compile</code> throws an error that gives the path into the JSON for an unknown keyword, an unregistered function or an expression that <code className="inline">compile</code> cannot read.
      </>
    ),
    signatures: ["compile(json, { functions? }) → ElicitSpec"],
    options: [
      {
        name: "functions",
        type: "Record<string, Function>",
        default: "{}",
        desc: (
          <>
            The functions that the spec names with <code className="inline">{'{ "fn": "<name>" }'}</code>. A name in <code className="inline">functions</code> overrides the same name set with <code className="inline">registerFunction</code>.
          </>
        ),
      },
    ],
    returns: "A spec that builds one chart. Call compile again for each further chart.",
  },
  {
    name: "registerFunction(name, fn)",
    json: false,
    summary: (
      <>
        Registers a function for every later <code className="inline">compile()</code>. Registering a name again replaces the earlier function.
      </>
    ),
    signatures: ["registerFunction(name, fn) → void"],
  },
  {
    name: "recorder(options?)",
    json: false,
    summary: (
      <>
        Writes a spec built in JavaScript as JSON. <code className="inline">recorder()</code> returns the namespaces <code className="inline">plot</code>, <code className="inline">elements</code>, <code className="inline">edit</code>, <code className="inline">constraints</code>, <code className="inline">layout</code>, <code className="inline">guides</code>, <code className="inline">looks</code>, <code className="inline">widgets</code> and <code className="inline">format</code>. Build the spec from these namespaces, then call <code className="inline">toJSON(spec)</code>. While recording, a factory returns its JSON descriptor. <code className="inline">live(fn)</code> runs <code className="inline">fn</code> with factories that build real objects, for a function in the spec that calls a factory. <code className="inline">stop()</code> ends the recording, and the factories build real objects from then on.
      </>
    ),
    signatures: [
      "recorder({ functions? }) → Recorder",
      "recorder.toJSON(spec) → { json, functions }",
      "recorder.live(fn) → the value fn returns",
      "recorder.stop() → void",
    ],
    options: [
      {
        name: "functions",
        type: "Record<string, Function>",
        default: "{}",
        desc: "Names for the functions that the spec uses. toJSON names a function left out after its option.",
      },
    ],
  },
];
