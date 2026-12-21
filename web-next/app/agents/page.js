'use client';
import { useState } from 'react';
import Icon from '@/components/Icon';
import PageHeader from '@/components/ui/PageHeader';
import Connect from '@/components/agents/Connect';
import Session from '@/components/agents/Session';
import useAgents from '@/components/agents/useAgents';
import './agents.css';

const WHO = [['website', 'From this website'], ['house_agents', 'Our agents'], ['outside_agents', 'Outside agents'], ['direct_api', 'Direct API'], ['sample_data', 'Sample data'], ['unlabelled', 'Before labels']];

export default function AgentsPage() {
  const { agents, usage, error, sessions, start, stop, answer, clear } = useAgents();
  const [picked, setPicked] = useState('');
  const id = picked || agents?.[0]?.id;
  const agent = agents?.find((a) => a.id === id);
  const state = (s) => (s?.log.some((e) => e.state === 'waiting') ? ['is-amber', 'Needs your answer'] : s?.busy ? ['is-blue', 'Working'] : s?.log.length ? ['is-ok', 'Done'] : ['', 'Ready']);

  return (
    <main className="v3-page">
      <PageHeader title="Agents">Agents that pay on your behalf. Each one follows your rules and must pass Kavach before any money moves.</PageHeader>
      {error && <div className="v3-error" role="alert"><Icon name="alert" /><span>{error}</span></div>}
      <div className="ag-desk">
        <div className="ag-side">
          <nav className="v3-card ag-list" aria-label="Agents">
            <h2>Our agents</h2>
            {!agents && !error && <div className="v3-skel" style={{ height: 150 }} aria-busy="true" />}
            {agents?.map((a) => {
              const [tone, text] = state(sessions[a.id]);
              return <button key={a.id} type="button" className="k-row" aria-current={id === a.id ? 'true' : undefined} onClick={() => setPicked(a.id)}><i className={'k-dot ' + tone} aria-hidden="true" /><strong>{a.name}</strong><em>{text}</em></button>;
            })}
            <h2>Yours</h2>
            <button type="button" className="k-row" aria-current={id === 'connect' ? 'true' : undefined} onClick={() => setPicked('connect')}><i className="k-dot" aria-hidden="true" /><strong>Connect an agent</strong><em>Claude Code, Cursor and others</em></button>
          </nav>
          <section className="v3-card ag-usage" aria-labelledby="us-h">
            <h2 id="us-h">Who asked for checks</h2>
            <dl>{WHO.filter(([k]) => k !== 'unlabelled' || usage?.checks[k]).map(([k, label]) => <div key={k} className="k-kv"><dt>{label}</dt><dd>{usage ? usage.checks[k] : '…'}</dd></div>)}</dl>
            <p>Recent payment checks. Our agents are test users and are never counted as people.</p>
          </section>
        </div>
        {id === 'connect' ? <Connect /> : agent
          ? <Session key={agent.id} agent={agent} session={sessions[agent.id]} onStart={(t) => start(agent.id, t)} onStop={() => stop(agent.id)} onAnswer={(yes) => answer(agent.id, yes)} onClear={() => clear(agent.id)} />
          : !error && <div className="v3-card v3-skel" style={{ height: 520 }} aria-busy="true" />}
      </div>
    </main>
  );
}
