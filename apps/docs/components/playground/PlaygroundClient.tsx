'use client';

import dynamic from 'next/dynamic';

// Client only: the playground starts from a shared link or the last session,
// both of which only the browser knows.
const SpecPlayground = dynamic(() => import('./SpecPlayground').then((m) => m.SpecPlayground), {
  ssr: false,
  loading: () => <div className="sp-loading">Loading the playground…</div>,
});

export function PlaygroundClient() {
  return <SpecPlayground />;
}
