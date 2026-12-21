'use client';
import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import { analyze, MAX_TEXT } from '@/lib/shield/analyze';
import './check.css';

const SAMPLES = [
  ['Fake KYC', 'Your KYC expires today. Share your OTP to keep your bank account active.'],
  ['QR refund', 'You have a refund of Rs 2,400. Scan this QR code to receive it now.'],
  ['Real notice', 'Payment received. Rs 480 has been credited to your account. No action required.'],
];
const T = {
  en: { likely_scam: ['is-red', 'shield-alert', 'This looks like a scam'], suspicious: ['is-amber', 'alert', 'Do not trust this yet'], probably_fine: ['is-ok', 'shield-check', 'This looks routine'],
    why: 'Why', now: 'What to do now', family: 'Message for someone you trust', copy: 'Copy message', copied: 'Copied.' },
  hi: { likely_scam: ['is-red', 'shield-alert', 'यह धोखा लगता है'], suspicious: ['is-amber', 'alert', 'अभी इस पर भरोसा न करें'], probably_fine: ['is-ok', 'shield-check', 'यह सामान्य लगता है'],
    why: 'क्यों', now: 'अभी क्या करें', family: 'किसी भरोसेमंद व्यक्ति के लिए संदेश', copy: 'संदेश कॉपी करें', copied: 'कॉपी हो गया.' },
};

export default function CheckPage() {
  const [text, setText] = useState('');
  const [lang, setLang] = useState('en');
  const [checked, setChecked] = useState('');
  const t = T[lang];
  const v = checked && analyze(checked, lang);
  const [tone, icon, title] = v ? t[v.verdict] : [];
  const pick = (sample) => { setText(sample); setChecked(sample); };

  async function copy() {
    try { await navigator.clipboard.writeText(v.family_message); toast.success(t.copied); }
    catch { toast.error('Copying is blocked here. Select the text instead.'); }
  }
  return (
    <main className="v3-page">
      <PageHeader title="Message check" actions={<div className="k-seg" role="group" aria-label="Language of the answer"><button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button><button type="button" aria-pressed={lang === 'hi'} onClick={() => setLang('hi')} lang="hi">हिन्दी</button></div>}>
        Paste a message that asks you for money or a code. It is checked on this device and is not sent anywhere.
      </PageHeader>
      <div className="ck-grid">
        <section className="v3-card">
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) setChecked(text.trim()); }}>
            <label className="k-label" htmlFor="ck-text">The message</label>
            <textarea id="ck-text" className="ck-text" rows={8} maxLength={MAX_TEXT} value={text} onChange={(e) => { setText(e.target.value); setChecked(''); }} placeholder="Paste an SMS, WhatsApp message or email" />
            <div className="ck-actions">
              <button type="submit" className="v3-btn v3-btn-primary" disabled={!text.trim()}>Check message</button>
              {text && <button type="button" className="v3-btn v3-btn-outline" onClick={() => { setText(''); setChecked(''); }}>Clear</button>}
            </div>
          </form>
          <div className="ck-samples"><span>Try an example</span>{SAMPLES.map(([name, sample]) => <button key={name} type="button" className="v3-btn v3-btn-outline v3-btn-sm" onClick={() => pick(sample)}>{name}</button>)}</div>
        </section>
        <section className="v3-card" aria-live="polite" aria-label="Result" lang={lang}>
          {!v ? <div className="k-empty"><Icon name="shield" /><h2>Your answer appears here</h2><p>You will see whether it matches a known scam, and what to do next.</p></div> : (
            <>
              <div className={'k-verdict ck-verdict ' + tone}><Icon name={icon} /><div><h2>{title}</h2><p>{v.confidence_note}</p></div></div>
              <h3>{t.why}</h3>
              <ul className="ck-list">{v.reasons.map((r) => <li key={r.signal}>{r.text}</li>)}</ul>
              <h3>{t.now}</h3>
              <ul className="ck-list">{[...v.do_now, ...v.dont].map((d) => <li key={d}>{d}</li>)}</ul>
              {v.verdict !== 'probably_fine' && <><h3>{t.family}</h3><p className="ck-family">{v.family_message}</p><button type="button" className="v3-btn v3-btn-outline" onClick={copy}>{t.copy}</button></>}
              <p className="ck-note">{v.disclaimer} <a href={v.report_to[0].url} target="_blank" rel="noopener noreferrer">{v.report_to[0].name}</a> ({v.report_to[0].hint})</p>
            </>
          )}
        </section>
      </div>
      <p className="ck-next">Want limits on what can be paid at all? <Link href="/vault">Set family rules</Link></p>
    </main>
  );
}
