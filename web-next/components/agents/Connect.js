'use client';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import Icon from '@/components/Icon';
import { TOOLS } from '@/lib/agents/tools';

const json = (v) => JSON.stringify(v, null, 2);
const CLIENTS = [
  ['claude', 'Claude Code', 'Run this in a terminal.', (u) => `claude mcp add --transport http kavach ${u}`],
  ['cursor', 'Cursor', 'Add this to .cursor/mcp.json.', (u) => json({ mcpServers: { kavach: { url: u } } })],
  ['vscode', 'VS Code', 'Add this to .vscode/mcp.json.', (u) => json({ servers: { kavach: { type: 'http', url: u } } })],
  ['codex', 'Codex', 'Add this to ~/.codex/config.toml.', (u) => `[mcp_servers.kavach]\nurl = "${u}"`],
  ['http', 'Your own agent', 'Any language that can send a web request.', (u) => `curl -X POST ${u} \\\n  -H "Content-Type: application/json" \\\n  -d '${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'check_payment', arguments: { payee_vpa: 'sharmakirana@ptys', payee_name: 'Sharma Kirana Store', amount: 480 } } })}'`],
];

export default function Connect() {
  const [origin, setOrigin] = useState('');
  const [client, setClient] = useState('claude');
  const [test, setTest] = useState(null);
  useEffect(() => setOrigin(window.location.origin), []);
  const [, , where, code] = CLIENTS.find(([id]) => id === client);
  const snippet = code(origin + '/api/mcp');

  async function copy() {
    try { await navigator.clipboard.writeText(snippet); toast.success('Copied.'); }
    catch { toast.error('Copying is blocked here. Select the text instead.'); }
  }
  async function check() {
    setTest({ busy: true });
    const rpc = async (method, params) => {
      const r = await fetch('/api/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      const d = await r.json();
      if (d.error || d.result?.isError) throw new Error(d.error?.message || d.result.content[0].text);
      return d.result;
    };
    try {
      await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kavach-web', version: '1' } });
      const { tools } = await rpc('tools/list');
      const m = await rpc('tools/call', { name: 'check_message', arguments: { text: 'Your KYC expires today. Share your OTP.' } });
      setTest({ ok: true, text: `Working. ${tools.length} tools are available and a test message came back as “${m.structuredContent.verdict.replaceAll('_', ' ')}”.` });
    } catch (e) { setTest({ ok: false, text: 'The connection did not work. ' + e.message }); }
  }

  return (
    <div className="ag-connect">
      <section className="v3-card" aria-labelledby="cn-h">
        <div className="v3-card-head"><div><h2 id="cn-h">Connect your own agent</h2><p>It asks Kavach before it pays. No sign-up, and nothing to install.</p></div></div>
        <div className="k-seg" role="group" aria-label="Your agent">{CLIENTS.map(([id, label]) => <button key={id} type="button" aria-pressed={client === id} onClick={() => setClient(id)}>{label}</button>)}</div>
        <p className="k-text ag-where">{where}</p>
        <div className="ag-code"><pre tabIndex={0}>{snippet}</pre><button type="button" className="v3-btn v3-btn-sm" onClick={copy}>Copy</button></div>
        <div className="ag-test">
          <button type="button" className="v3-btn v3-btn-outline" onClick={check} disabled={test?.busy}>{test?.busy ? 'Testing' : 'Test the connection'}</button>
          <p role="status" className={test?.ok ? 'is-ok' : test?.ok === false ? 'is-red' : ''}>{test?.text}</p>
        </div>
      </section>
      <section className="v3-card" aria-labelledby="tl-h">
        <div className="v3-card-head"><div><h2 id="tl-h">What it can do</h2><p>No tool can approve, release or pay. Only the account holder can.</p></div></div>
        <ul className="ag-tools">{TOOLS.map((t) => <li key={t.name}><span className="k-tile"><Icon name={t.name === 'check_payment' ? 'shield-check' : t.name === 'check_message' ? 'doc' : t.name === 'test_rules' ? 'scale' : 'link'} /></span><div><strong>{t.title}</strong> <code>{t.name}</code><p>{t.description}</p></div></li>)}</ul>
      </section>
    </div>
  );
}
