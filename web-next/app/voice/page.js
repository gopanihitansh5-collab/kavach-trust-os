import SafetyCheck from '@/components/customer/SafetyCheck';
import PageHeader from '@/components/ui/PageHeader';

export const metadata = { title: 'Voice check' };

export default function VoicePage() {
  return (
    <main className="v3-page">
      <PageHeader title="Voice check">Questions are read aloud, and you can answer by speaking. Tapping or typing always works too. Your browser turns speech into text; Kavach never receives the audio.</PageHeader>
      <SafetyCheck voice />
    </main>
  );
}
