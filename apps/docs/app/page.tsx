import { Landing } from '../components/landing/Landing';

export const metadata = {
  title: 'Elicit.js',
  description:
    'Unlike other UI libraries, you are not limited to a set of predefined components like buttons, checkboxes, and dropdowns. Almost anything can be a way for users to give you inputs. Elicit.js builds them from a concise, declarative grammar.',
};

export default function Home() {
  return <Landing />;
}
