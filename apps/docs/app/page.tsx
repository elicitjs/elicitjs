import { Landing } from '../components/landing/Landing';

export const metadata = {
  title: 'Elicit.js',
  description:
    'Elicit.js builds inputs from a concise, declarative grammar. Besides buttons, checkboxes and dropdowns, you can ask people to answer with a chart, a glyph or a diagram.',
};

export default function Home() {
  return <Landing />;
}
