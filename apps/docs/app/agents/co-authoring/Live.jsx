'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Elicit, compile } from '@elicit';
import { exchange } from 'elicitjs/agent';
import { createStateStore } from '@json-render/core';
import { JSONUIProvider, Renderer } from '@json-render/react';
import { registry } from 'elicitjs-json-render';
import { A2uiSurface, MessageProcessor, catalog } from 'elicitjs-a2ui';
import styles from './live.module.css';

const calm = { valence: 0.52, arousal: -0.48 };
const excited = { valence: 0.7, arousal: 0.7 };

function emotionSpec(edits = []) {
  return {
    width: 320, height: 320, axes: false,
    margins: { top: 44, right: 32, bottom: 44, left: 32 },
    schema: {
      valence: { type: 'quantitative', domain: [-1, 1] },
      arousal: { type: 'quantitative', domain: [-1, 1] },
    },
    data: [calm],
    marks: [{
      type: 'face', size: 27,
      channels: {
        x: { field: 'valence', edit: { type: 'move', channels: ['x', 'y'] } },
        y: { field: 'arousal' },
        mouthCurve: { field: 'valence' },
        eyeScale: { field: 'arousal' },
        browHeight: { field: 'arousal' },
      },
      edits,
    }],
  };
}

export const spec = emotionSpec();
const editable = emotionSpec([
  { type: 'select' },
  { type: 'create', name: 'addFace', gesture: 'commit', channels: ['x', 'y'] },
]);
// The composite's hit box is internal. Give the row action a scene mark
// underneath the face so edits({ index }) can check the selected row.
editable.marks.unshift({
  type: 'point', size: 1,
  channels: { x: { field: 'valence' }, y: { field: 'arousal' }, fill: { value: 'transparent' } },
  edits: [{ type: 'remove', name: 'removeFace', gesture: 'commit' }],
});

export function MoodMap({ children }) {
  return <div className={styles.plot}>
    <div className={styles.frame}>
      <div className={styles.quadrants}>
        <span>Tense</span><span>Excited</span>
        <span>Sad</span><span>Calm</span>
      </div>
      <div className={styles.energy}>High energy</div>
      {children}
      <div className={styles.energy}>Low energy</div>
      <div className={styles.pleasure}><span>Unpleasant</span><span>Pleasant</span></div>
    </div>
  </div>;
}

export function display(value) {
  return JSON.stringify(value, (_, v) => typeof v === 'number' ? Number(v.toFixed(2)) : v);
}

export function ActionsDemo() {
  const host = useRef(null);
  const [view, setView] = useState(null);
  useEffect(() => {
    const group = Elicit.charts(compile(editable));
    const data = group.dataset;
    const ex = exchange(group, { spec: editable });
    const node = host.current;
    node.replaceChildren(Object.values(group.charts)[0].dom());
    function run(action) {
      const count = data.getData().length;
      ex.apply(action.op, { actor: 'person' });
      if (action.kind === 'create' && data.getData().length > count) data.select(count);
    }
    const refresh = () => setView({ actions: ex.describe().actions, rows: data.getData(), run });
    ex.on('change', refresh);
    ex.on('select', refresh);
    refresh();
    return () => {
      ex.destroy();
      group.destroy();
      node.replaceChildren();
    };
  }, []);
  return <div className={styles.demo}>
    <div className={styles.controls}>{view?.actions.map(a =>
      <button key={a.id} disabled={!a.enabled} title={a.reason} onClick={() => view.run(a)}>{a.label}</button>
    )}</div>
    <MoodMap><div ref={host} /></MoodMap>
    <output>{view?.rows.length ? display(view.rows) : 'Add a face to start again.'}</output>
  </div>;
}

const tree = { root: 'mood', elements: { mood: {
  type: 'ElicitChart', props: { spec, rows: { $bindState: '/answer' } }, children: [],
} } };

export function JsonDemo() {
  const [store] = useState(() => createStateStore({}));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return <div className={styles.demo}>
    <MoodMap>
      <JSONUIProvider registry={registry} store={store}>
        <Renderer registry={registry} spec={tree} />
      </JSONUIProvider>
    </MoodMap>
    <output>/answer · {display(state.answer)}</output>
    <div className={styles.controls}>
      <button onClick={() => store.set('/answer', [excited])}>Set Excited from the store</button>
      <button onClick={() => store.set('/answer', [calm])}>Reset</button>
    </div>
  </div>;
}

export function A2uiDemo() {
  const [surface, setSurface] = useState(null);
  const [action, setAction] = useState(null);
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const processor = new MessageProcessor([catalog]);
    const surfaceId = 'mood';
    const rows = { '@path': '/answer' };
    const event = name => ({ event: { name, context: { rows } } });
    processor.processMessages([
      { version: '1.0', createSurface: { surfaceId, catalogId: catalog.id } },
      { version: '1.0', updateComponents: { surfaceId, components: [{
        id: 'root', component: 'ElicitChart', spec, rows,
        onChange: event('changed'), onSubmit: event('submitted'),
      }] } },
    ]);
    const model = processor.model.surfacesMap.get(surfaceId);
    const actions = model.onAction.subscribe(setAction);
    const changes = model.dataModel.subscribe('/answer', setRows);
    setSurface(model);
    return () => {
      actions.unsubscribe();
      changes.unsubscribe();
      processor.dispose();
    };
  }, []);
  return <div className={styles.demo}>
    <MoodMap>{surface && <A2uiSurface surface={surface} />}</MoodMap>
    <output>/answer · {display(rows)}</output>
    <output>Last event · {action ? display({ name: action.name, context: action.context }) : 'No event yet'}</output>
    <div className={styles.controls}>
      <button disabled={!surface} onClick={() => surface.dataModel.set('/answer', [excited])}>
        Set Excited from the model
      </button>
    </div>
  </div>;
}
