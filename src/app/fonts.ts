import { IBM_Plex_Mono, Plus_Jakarta_Sans, Source_Serif_4 } from 'next/font/google';

// A modern sans for the interface; a serif only for quoted RBI text.
export const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-rl-serif', display: 'swap' });
export const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-rl-sans', display: 'swap' });
// A monospace for citation chips and small labels, so paragraph references read like references.
export const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-rl-mono', display: 'swap' });
