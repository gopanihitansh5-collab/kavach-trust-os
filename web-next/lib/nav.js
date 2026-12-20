export const SURFACES = [
  {
    id: 'ops',
    label: 'Ops',
    fullLabel: 'Operations',
    home: '/',
    description: 'Monitor payments, investigate cases, and explore fraud rings',
    pages: [
      {
        href: '/',
        label: 'Command Centre',
        shortLabel: 'Overview',
        icon: 'scale',
        subtitle: 'Portfolio pulse, live cases, graph snapshot and evidence',
        match: (p) => p === '/',
      },
      {
        href: '/cases',
        label: 'Case Desk',
        shortLabel: 'Cases',
        icon: 'doc',
        subtitle: 'Investigate cases, resolve holds, alert contacts and generate briefs',
        match: (p) => p.startsWith('/cases'),
      },
      {
        href: '/graph',
        label: 'Trust Graph',
        shortLabel: 'Graph',
        icon: 'network',
        subtitle: 'Interactive fraud network, shared devices, and mule rings',
        match: (p) => p.startsWith('/graph'),
      },
      {
        href: '/analytics',
        label: 'Analytics',
        shortLabel: 'Analytics',
        icon: 'graph',
        subtitle: 'Typology mix, screening funnel, and lifecycle outcomes',
        match: (p) => p.startsWith('/analytics'),
      },
      {
        href: '/copilot',
        label: 'Ask Kavach AI',
        shortLabel: 'Copilot',
        icon: 'bot',
        subtitle: 'Grounded analyst copilot with case-level context',
        match: (p) => p.startsWith('/copilot'),
      },
      {
        href: '/playbooks',
        label: 'Playbooks',
        shortLabel: 'Playbooks',
        icon: 'flag',
        subtitle: 'Scam patterns, red flags, and customer-facing advice',
        match: (p) => p.startsWith('/playbooks'),
      },
    ],
  },
  {
    id: 'customer',
    label: 'Customer',
    fullLabel: 'Customer Demo',
    home: '/customer',
    description: 'Experience the pre-payment safety check from a payer perspective',
    pages: [
      {
        href: '/customer',
        label: 'Safety Check',
        shortLabel: 'Check',
        icon: 'user',
        subtitle: 'Interactive phone flow: release, adaptive check, hold, or block',
        match: (p) => p.startsWith('/customer'),
      },
      {
        href: '/voice',
        label: 'Voice Lab',
        shortLabel: 'Voice',
        icon: 'phone',
        subtitle: 'Approved-script voice check with Whisper and Piper / ElevenLabs',
        match: (p) => p.startsWith('/voice'),
      },
      {
        href: '/trusted-contacts',
        label: 'Trusted Contacts',
        shortLabel: 'Contacts',
        icon: 'users',
        subtitle: 'Protection preferences and simulated family alert history',
        match: (p) => p.startsWith('/trusted-contacts'),
      },
    ],
  },
  {
    id: 'proof',
    label: 'Proof',
    fullLabel: 'Verification',
    home: '/verify',
    description: 'Run live system checks, inspect the evidence chain, and review controls',
    pages: [
      {
        href: '/verify',
        label: 'Verification Lab',
        shortLabel: 'Verify',
        icon: 'target',
        subtitle: 'Execute live checks across scoring, graph, copilot, and guardrails',
        match: (p) => p.startsWith('/verify'),
      },
      {
        href: '/audit',
        label: 'Audit & Evidence',
        shortLabel: 'Audit',
        icon: 'link',
        subtitle: 'Tamper-evident hash-chained decision trail and redacted export',
        match: (p) => p.startsWith('/audit'),
      },
      {
        href: '/judge',
        label: 'Evaluation & Proof',
        shortLabel: 'Evaluation',
        icon: 'shield-check',
        subtitle: 'Control matrix, verification results, and scope boundaries',
        match: (p) => p.startsWith('/judge'),
      },
      {
        href: '/health',
        label: 'System Health',
        shortLabel: 'Health',
        icon: 'clock',
        subtitle: 'Live provider status, active policy thresholds, and case storage',
        match: (p) => p.startsWith('/health'),
      },
    ],
  },
];

export const ALL_PAGES = SURFACES.flatMap((surface) =>
  surface.pages.map((page) => ({ ...page, surfaceId: surface.id, surfaceLabel: surface.fullLabel }))
);

export function findCurrentPage(pathname = '/') {
  return ALL_PAGES.find((page) => page.match(pathname)) || ALL_PAGES[0];
}

export function findCurrentSurface(pathname = '/') {
  const page = findCurrentPage(pathname);
  return SURFACES.find((s) => s.id === page.surfaceId) || SURFACES[0];
}
