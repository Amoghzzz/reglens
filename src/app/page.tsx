import type { Metadata } from 'next';
import ChatApp from '../components/reglens/ChatApp';
import { mono, sans, serif } from './fonts';

export const metadata: Metadata = {
  title: 'RegLens: check journeys against RBI rules, with verified citations',
  description:
    'Check a product journey or policy against the RBI Master Directions for banks, NBFCs and other regulated entities. Every point cites the exact paragraph, and every citation is checked against the source.',
};

export default function Page() {
  return (
    <div className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <ChatApp />
    </div>
  );
}
