/* The three outcomes on one 0 to 100% scale. */
export default function RiskRule({ release = 0.3, block = 0.75, minutes = 60 }) {
  const a = Math.round(release * 100), b = Math.round(block * 100);
  return (
    <div className="k-rule" role="group" aria-label="What happens at each level of risk" style={{ gridTemplateColumns: `${a}fr ${b - a}fr ${100 - b}fr` }}>
      <div className="is-ok"><strong>Let through</strong><span>Below {a}%</span></div>
      <div className="is-amber"><strong>Hold for {minutes} minutes</strong><span>{a}% to {b - 1}%</span></div>
      <div className="is-red"><strong>Block</strong><span>{b}% or more</span></div>
    </div>
  );
}
