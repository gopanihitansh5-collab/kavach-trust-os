import { Suspense } from 'react';
import CaseDesk from '@/components/cases/CaseDesk';

export const metadata = { title: 'Case desk' };

export default function CasesPage() {
  return <Suspense><CaseDesk /></Suspense>;
}
