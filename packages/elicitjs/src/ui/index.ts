// The `ui` namespace: interactive UI laid over a chart after it is made, driving
// it through external control. Not a grammar namespace: nothing here is a spec
// keyword, and none of it has a JSON form.
//
//   attach(chart, parts)   lay parts over a chart
//   custom(mount)          a part of your own
//   contextMenu, actions, handles   the general parts
//   network                the preset for a node-link chart
export { attach, custom } from './attach.ts';
export { contextMenu } from './parts/contextMenu.ts';
export { actions } from './parts/actions.ts';
export { handles } from './parts/handles.ts';
export { network } from './network.ts';
export { sets } from './sets.ts';
