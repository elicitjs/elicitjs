'use client';

import { useState } from 'react';
import { createLibrary, Renderer } from '@openuidev/react-lang';
import { createElicitChart } from 'elicitjs-openui';
import { display, MoodMap, spec } from '../Live';
import styles from '../live.module.css';

const library = createLibrary({
  components: [createElicitChart({ mood: spec })],
  root: 'ElicitChart',
});
const response = 'root = ElicitChart("mood", $answer, "Submit")';

export function OpenUiDemo() {
  const [rows, setRows] = useState(spec.data);
  const [saved, setSaved] = useState(null);
  const [initial, setInitial] = useState({ $answer: spec.data });

  function restore() {
    const next = initial.$answer !== spec.data ? spec.data : [{ valence: 0.7, arousal: 0.7 }];
    setRows(next);
    setInitial({ $answer: next });
  }

  return <div className={styles.demo}>
    <code>{response}</code>
    <MoodMap>
      <Renderer library={library} response={response} initialState={initial}
        onStateUpdate={state => setRows(state.$answer)}
        onAction={event => setSaved(event.params.rows)} />
    </MoodMap>
    <output>$answer · {display(rows)}</output>
    <output>Last submission · {saved ? display(saved) : 'No answer yet'}</output>
    <div className={styles.controls}>
      <button onClick={restore}>{initial.$answer !== spec.data ? 'Restore Calm' : 'Restore Excited'}</button>
    </div>
  </div>;
}
