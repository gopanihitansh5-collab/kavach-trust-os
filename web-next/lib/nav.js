export const SURFACES = [
  {
    id: 'ops',
    label: 'Ops',
    fullLabel: 'Operations',
    home: '/ops',
    description: 'Monitor payments, investigate cases, and explore fraud rings',
    pages: [
      {
        href: '/ops',
        label: 'Command centre',
        shortLabel: 'Overview',
        icon: 'home',
        subtitle: 'What needs attention now',
        match: (p) => p.startsWith('/ops'),
      },
      {
        href: '/cases',
        label: 'Case desk',
        shortLabel: 'Cases',
        icon: 'doc',
        subtitle: 'Investigate and resolve held payments',
        match: (p) => p.startsWith('/cases'),
      },
      {
        href: '/graph',
        label: 'Trust graph',
        shortLabel: 'Graph',
        icon: 'network',
        subtitle: 'How suspicious accounts are connected',
        match: (p) => p.startsWith('/graph'),
      },
      {
        href: '/analytics',
        label: 'Analytics',
        shortLabel: 'Analytics',
        icon: 'graph',
        subtitle: 'Scam patterns and outcomes',
        match: (p) => p.startsWith('/analytics'),
      },
      {
        href: '/copilot',
        label: 'Ask Kavach',
        shortLabel: 'Copilot',
        icon: 'bot',
        subtitle: 'Questions about cases, answered from the data',
        match: (p) => p.startsWith('/copilot'),
      },
      {
        href: '/playbooks',
        label: 'Playbooks',
        shortLabel: 'Playbooks',
        icon: 'flag',
        subtitle: 'Red flags and what to tell the customer',
        match: (p) => p.startsWith('/playbooks'),
      },
    ],
  },
  {
    id: 'customer',
    label: 'Customer',
    fullLabel: 'Customer',
    home: '/customer',
    description: 'Experience the pre-payment safety check from a payer perspective',
    pages: [
      {
        href: '/customer',
        label: 'Safety check',
        shortLabel: 'Check',
        icon: 'user',
        subtitle: 'What the customer sees on their phone',
        match: (p) => p.startsWith('/customer'),
      },
      {
        href: '/check',
        label: 'Message check',
        shortLabel: 'Message',
        icon: 'doc',
        subtitle: 'Is this message a scam?',
        match: (p) => p.startsWith('/check'),
      },
      {
        href: '/vault',
        label: 'Family rules',
        shortLabel: 'Rules',
        icon: 'flag',
        subtitle: 'What may be paid, and what needs you',
        match: (p) => p.startsWith('/vault'),
      },
      {
        href: '/voice',
        label: 'Voice check',
        shortLabel: 'Voice',
        icon: 'phone',
        subtitle: 'The same check, spoken',
        match: (p) => p.startsWith('/voice'),
      },
      {
        href: '/trusted-contacts',
        label: 'Trusted contacts',
        shortLabel: 'Contacts',
        icon: 'users',
        subtitle: 'Who is told when a payment is blocked',
        match: (p) => p.startsWith('/trusted-contacts'),
      },
    ],
  },
  {
    id: 'agents',
    label: 'Agents',
    fullLabel: 'Agents',
    home: '/agents',
    description: 'Give an agent a payment task and watch it follow your rules, or connect your own',
    pages: [
      {
        href: '/agents',
        label: 'Agents',
        shortLabel: 'Agents',
        icon: 'bot',
        subtitle: 'Agents that must pass Kavach before they pay',
        match: (p) => p.startsWith('/agents'),
      },
    ],
  },
  {
    id: 'proof',
    label: 'Proof',
    fullLabel: 'Assurance',
    home: '/verify',
    description: 'Run live system checks, inspect the evidence chain, and review controls',
    pages: [
      {
        href: '/risk',
        label: 'How risk is scored',
        shortLabel: 'Scoring',
        icon: 'scale',
        subtitle: 'The parameters, the method and what makes it different',
        match: (p) => p.startsWith('/risk'),
      },
      {
        href: '/governance',
        label: 'Governance',
        shortLabel: 'Governance',
        icon: 'lock',
        subtitle: 'Who decides, the controls, and where we stand on each rule',
        match: (p) => p.startsWith('/governance'),
      },
      {
        href: '/verify',
        label: 'Live checks',
        shortLabel: 'Verify',
        icon: 'target',
        subtitle: 'Run the system checks yourself',
        match: (p) => p.startsWith('/verify'),
      },
      {
        href: '/audit',
        label: 'Audit trail',
        shortLabel: 'Audit',
        icon: 'link',
        subtitle: 'Every decision, tamper-evident',
        match: (p) => p.startsWith('/audit'),
      },
      {
        href: '/judge',
        label: 'Results & pilot',
        shortLabel: 'Evaluation',
        icon: 'shield-check',
        subtitle: 'Measured results, limits and the pilot plan',
        match: (p) => p.startsWith('/judge'),
      },
      {
        href: '/health',
        label: 'System health',
        shortLabel: 'Health',
        icon: 'clock',
        subtitle: 'Status, policy and the pause switch',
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
