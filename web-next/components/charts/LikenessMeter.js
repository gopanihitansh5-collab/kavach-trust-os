'use client';
import { clamp } from '@/lib/ops';
import './parts';

const BANDS = [
  { key: 'few', from: 0, to: 0.35, name: 'Few signs' },
  { key: 'some', from: 0.35, to: 0.65, name: 'Some signs' },
  { key: 'many', from: 0.65, to: 1, name: 'Many signs' },
];

/* How closely the payee resembles an account used to pass on stolen money. */
export default function LikenessMeter({ value }) {
  const v = clamp(value, 0, 1);
  const band = BANDS.find((b) => v < b.to) || BANDS[2];
  const score = Math.round(v * 100);
  return (
    <div className="ch-like">
      <div className="ch-like-top"><span>Resembles a mule account</span><strong>{band.name}</strong></div>
      <div className="ch-like-track" role="meter" aria-label="Resembles a mule account" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-valuetext={band.name + ', ' + score + ' out of 100'}>
        {BANDS.map((b) => <span key={b.key} className={b === band ? 'is-' + b.key : ''} style={{ flexGrow: b.to - b.from }} />)}
        <i style={{ left: score + '%' }} />
      </div>
      <p><b>{score} out of 100.</b> A mule account passes stolen money on. The score uses the account’s age, how many strangers pay it and earlier fraud reports.</p>
    </div>
  );
}
