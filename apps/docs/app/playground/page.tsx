import { PlaygroundClient } from '../../components/playground/PlaygroundClient';

export const metadata = {
  title: 'Playground · Elicit.js',
  description: 'Write a JSON spec and see the chart it builds, with hints, completions and one-click additions.',
};

export default function PlaygroundPage() {
  return <PlaygroundClient />;
}
