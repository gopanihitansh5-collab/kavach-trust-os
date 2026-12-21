import '@fontsource-variable/inter/wght.css';
import './globals.css';
import './ops.css';
import './v3.css';
import './design.css';
import Sprite from '@/components/Sprite';
import Shell from '@/components/Shell';

export const metadata = {
  title: { default: 'Kavach: stop scam payments before the money leaves', template: '%s · Kavach' },
  description: 'A safety check before a payment goes, for people and for the AI agents that pay for them. Fixed policy decides, and every decision leaves a receipt.',
  icons: { icon: '/icon.svg' },
};
export const viewport = { themeColor: '#101b2b' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><Sprite /><Shell>{children}</Shell></body>
    </html>
  );
}
