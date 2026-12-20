import TrustNetwork from '@/components/TrustNetwork';
import './graph.css';

export const metadata = {
  title: 'Trust graph',
  description: 'See how payers, accounts and shared phones connect, and follow the money through each suspected fraud ring.',
};

export default function GraphPage() {
  return <TrustNetwork />;
}
