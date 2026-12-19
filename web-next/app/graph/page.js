import TrustNetwork from '@/components/TrustNetwork';
import './graph.css';

export const metadata = {
  title: 'Trust Graph · Kavach',
  description: 'Kavach Trust Graph — the fraud network behind every UPI payment. Payer cohorts, shared handsets, mule hubs, cash-out points and detected fraud rings rendered as one live network.',
};

export default function GraphPage() {
  return <TrustNetwork />;
}
