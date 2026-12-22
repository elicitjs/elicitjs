# Warnings

Each prints `[elicit] <code>: <message>` once. `onWarning(cb)` gets `{ code, message, path, hint, key }`;
`path` locates it in the spec (`marks[0].channels.y.edit`) when known. The message names the exact fix.

| code | means | fix |
| --- | --- | --- |
| `unknown-option` | A key nothing reads; ignored. | Fix the spelling or remove it. |
| `invalid-value` | A value the option does not take. | Use a value or type the message lists. |
| `ignored-option` | A valid option that does nothing here. | Remove it. |
| `missing-option` | A required option is missing. | Add it. |
| `ignored-channel` | A channel this mark does not draw. | Remove it, or rename it. |
| `implicit-channel` | A column read with no channel naming it. | Name it in `channels`. |
| `channel-form` | A channel in a form it cannot take. | Use `field`, `value` or `datum`. |
| `no-schema` | Data with no schema. | Declare `schema`. |
| `undeclared-data` | A data column or table the schema lacks. | Declare it. |
| `unknown-column` | A column the table does not declare. | Name a declared one. |
| `unknown-table` | A table the schema does not declare. | Name a declared one. |
| `schema-incomplete` | A field or table lacks a type, domain, default or key. | Add it. |
| `type-mismatch` | A value contradicts its field's type. | Fix the value or type. |
| `out-of-domain` | A value outside its field's domain. | Widen the domain. |
| `seed-rows` | Seeded rows break a rule; kept. | Fix the data or rule. |
| `scale-mismatch` | A scale kind the feature cannot use. | Declare the field's type. |
| `structure-mismatch` | Needs a links table, or one declared a tree. | Declare the table in `schema.tables`. |
| `degraded-drawing` | Draws, but not as asked. | Change what the message names. |
| `edit-never-fires` | An edit that can never write. | Move it where it can act. |
| `edit-conflict` | Two edits or marks compete. | Keep one, or split with `when`. |
| `write-refused` | A write was refused; nothing changed. | Loosen the rule or domain. |
| `unknown-name` | No edit, event, theme, renderer or `expr` context has this name. | Use a listed name. |
| `bad-call` | A chart or `ui` call it cannot act on. | Call it as shown. |
| `renderer-unsupported` | The renderer cannot draw this. | Switch renderer. |
| `load-failed` | An image or WebGL did not load. | Check the URL or CORS. |
| `function-threw` | A spec function threw. | Fix the function. |
| `authoring` | A custom feature breaks its contract. | See /authoring. |
