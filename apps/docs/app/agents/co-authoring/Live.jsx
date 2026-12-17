'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Elicit, compile } from '@elicit';
import { exchange } from 'elicitjs/agent';
import { createStateStore } from '@json-render/core';
import { JSONUIProvider, Renderer } from '@json-render/react';
import { registry } from 'elicitjs-json-render';
import { A2uiSurface, MessageProcessor, catalog } from 'elicitjs-a2ui';
import styles from './live.module.css';

const risks = {
  width: 360, height: 220,
  schema: {
    likelihood: { type: 'quantitative', domain: [0, 100] },
    impact: { type: 'quantitative', domain: [0, 100] },
  },
  data: [{ likelihood: 25, impact: 65 }, { likelihood: 70, impact: 40 }],
  marks: [{
    type: 'point', size: 8,
    channels: {
      x: { field: 'likelihood', edit: { type: 'move' } },
      y: { field: 'impact', edit: { type: 'move' } },
    },
    edits: [
      { type: 'select' },
      { type: 'create', name: 'addRisk', gesture: 'commit' },
      { type: 'remove', name: 'removeRisk', gesture: 'commit' },
    ],
  }],
};

export function ActionsDemo() {
  const host = useRef(null);
  const [view, setView] = useState(null);
  useEffect(() => {
    const group = Elicit.charts(compile(risks));
    const data = group.dataset;
    const ex = exchange(group, { spec: risks });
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
    <div className={styles.plot} ref={host} />
    <output>{view?.rows.length} {view?.rows.length === 1 ? 'risk' : 'risks'} · {view?.actions.find(a => a.kind === 'remove')?.enabled
      ? 'One risk selected' : 'Select a point to remove a risk'}</output>
  </div>;
}

const spec = { widget: {
  type: 'likert', width: 360, question: 'How confident are you?',
  options: ['Low', 'Medium', 'High'], value: 'Medium',
} };
const tree = { root: 'rating', elements: { rating: {
  type: 'ElicitChart', props: { spec, rows: { $bindState: '/answer' } }, children: [],
} } };

export function JsonDemo() {
  const [store] = useState(() => createStateStore({}));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return <div className={styles.demo}>
    <div className={styles.plot}>
      <JSONUIProvider registry={registry} store={store}>
        <Renderer registry={registry} spec={tree} />
      </JSONUIProvider>
    </div>
    <output>/answer · {JSON.stringify(state.answer)}</output>
    <div className={styles.controls}>
      {['High', 'Medium'].map(choice =>
        <button key={choice} onClick={() => store.set('/answer', [{ choice }])}>
          {choice === 'High' ? 'Set High from the store' : 'Reset'}
        </button>)}
    </div>
  </div>;
}

export function A2uiDemo() {
  const [surface, setSurface] = useState(null);
  const [action, setAction] = useState(null);
  const [rows, setRows] = useState(null);
  useEffect(() => {
    const processor = new MessageProcessor([catalog]);
    const surfaceId = 'confidence';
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
    <div className={styles.plot}>{surface && <A2uiSurface surface={surface} />}</div>
    <output>/answer · {JSON.stringify(rows)}</output>
    <output>Last event · {action ? JSON.stringify({ name: action.name, context: action.context }) : 'No event yet'}</output>
    <div className={styles.controls}>
      <button disabled={!surface} onClick={() => surface.dataModel.set('/answer', [{ choice: 'High' }])}>
        Set High from the model
      </button>
    </div>
  </div>;
}
