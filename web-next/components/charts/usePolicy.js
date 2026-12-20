'use client';
import { useEffect, useState } from 'react';
import { call } from '@/lib/api';

/* The decision limits change only when the service is reconfigured, so one read per visit is enough. */
let pending = null;

export default function usePolicy() {
  const [policy, setPolicy] = useState(null);
  useEffect(() => {
    let live = true;
    pending = pending || call('/api/ops/summary').then((s) => s.policy || null).catch(() => { pending = null; return null; });
    pending.then((p) => { if (live) setPolicy(p); });
    return () => { live = false; };
  }, []);
  return policy;
}
