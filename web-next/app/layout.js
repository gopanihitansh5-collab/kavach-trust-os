import './globals.css';
import './ops.css';
import './stitch.css';
import Sprite from '@/components/Sprite';
import AppNav from '@/components/AppNav';

export const metadata = {
  title: 'Kavach · Trust OS for UPI payments',
  description: 'Kavach checks risky UPI payments before the money leaves: explainable risk, an adaptive safety conversation, a Trust Council investigation, deterministic policy and a hash-chained audit trail.',
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Sprite />
        <AppNav />
        {children}
      </body>
    </html>
  );
}
