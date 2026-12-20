import './globals.css';
import './ops.css';
import './stitch.css';
import './v3.css';
import Sprite from '@/components/Sprite';
import AppNav from '@/components/AppNav';
import TopBar from '@/components/TopBar';

export const metadata = {
  title: 'Kavach Trust OS — stop the scam, not the payment',
  description: 'Pre-payment trust layer for UPI: explainable risk, adaptive checks, a Trust Council, a live beneficiary graph, deterministic policy and tamper-evident evidence.',
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Sprite />
        <AppNav />
        <TopBar />
        {children}
      </body>
    </html>
  );
}
