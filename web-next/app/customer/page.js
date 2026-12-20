import SafetyCheck from '@/components/customer/SafetyCheck';
import PageHeader from '@/components/ui/PageHeader';

export const metadata = { title: 'Safety check' };

export default function CustomerPage() {
  return (
    <main className="v3-page">
      <PageHeader title="Safety check">Play the customer. Pick a payment on the phone and answer as they would.</PageHeader>
      <SafetyCheck />
    </main>
  );
}
