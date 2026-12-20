import OpsClient from '@/components/OpsClient';

export const metadata = {
  title: 'Case desk · Kavach Trust OS',
  description: 'Investigate cases, inspect the Trust Council trace, resolve holds, alert trusted contacts and generate AI briefs.',
};

export default function CasesPage() {
  return <div className="v3-cases"><OpsClient /></div>;
}
