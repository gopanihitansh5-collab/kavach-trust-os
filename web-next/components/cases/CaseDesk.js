'use client';
import { toast } from 'sonner';
import Icon from '@/components/Icon';
import Confirm from '@/components/ui/Confirm';
import PageHeader from '@/components/ui/PageHeader';
import { call } from '@/lib/api';
import CaseDetail from './CaseDetail';
import CaseList from './CaseList';
import useCaseDesk from './useCaseDesk';

export default function CaseDesk() {
  const desk = useCaseDesk();
  const { cases, detail } = desk;

  async function seed() {
    try { await call('/api/demo/seed', { method: 'POST' }); await desk.reload(); toast.success('Sample cases loaded.'); }
    catch (e) { toast.error(e.message); }
  }

  return (
    <main className="v3-page">
      <PageHeader title="Case desk">Review payments Kavach held or blocked, and decide what happens next.</PageHeader>
      {desk.error && <div className="v3-error" role="alert"><Icon name="alert" /><span>{desk.error}</span><button type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={desk.reload}>Try again</button></div>}
      {!cases && !desk.error && <div className="k-desk" aria-busy="true"><div className="v3-skel" style={{ height: 420 }} /><div className="v3-skel" style={{ height: 420 }} /></div>}
      {cases && !cases.length && (
        <div className="v3-card k-empty"><Icon name="doc" /><h3>No cases yet</h3><p>A case appears here each time Kavach checks a payment.</p><button type="button" id="seed-btn" className="v3-btn v3-btn-primary" onClick={seed}>Load sample cases</button></div>
      )}
      {cases?.length > 0 && (
        <div className="k-desk" data-view={desk.picked ? 'detail' : 'list'}>
          <CaseList cases={cases} selectedId={desk.selectedId} onSelect={desk.select} policy={desk.policy} playbooks={desk.playbooks} />
          <div className="k-detail">
            <button type="button" className="v3-btn v3-btn-outline k-back" onClick={() => desk.select('')}><Icon name="chevron" />All cases</button>
            {desk.detailError ? <div className="v3-card k-empty" role="alert"><Icon name="alert" /><h3>{desk.detailError}</h3><button type="button" className="v3-btn v3-btn-outline" onClick={() => desk.select('')}>Show all cases</button></div>
              : detail ? <CaseDetail key={detail.case_id} c={detail} playbooks={desk.playbooks} policy={desk.policy} busy={desk.busy} onAct={desk.act} />
              : <div className="v3-skel" style={{ height: 420 }} aria-busy="true" />}
          </div>
        </div>
      )}
      <Confirm request={desk.confirm} onSettle={desk.settle} />
    </main>
  );
}
