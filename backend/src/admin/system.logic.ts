/** Alertes de supervision à partir d'un instantané du système : fonction pure, testable. */
export interface SystemSnapshot {
  dbUp: boolean;
  dbLatencyMs: number;
  rssMb: number;
  serverErrors24h: number;
  schedulerEnabled: boolean;
  listingsPending: number;
  reportsOpen: number;
  identityPending: number;
}

export type SystemAlert = 'db_down' | 'db_slow' | 'memory_high' | 'errors_high' | 'scheduler_off' | 'backlog_listings' | 'backlog_reports' | 'backlog_identity';

export const SYSTEM_LIMITS = { dbSlowMs: 1500, rssMb: 450, errors24h: 20, listings: 30, reports: 15, identity: 20 } as const;

export function systemAlerts(s: SystemSnapshot): SystemAlert[] {
  const out: SystemAlert[] = [];
  if (!s.dbUp) out.push('db_down');
  else if (s.dbLatencyMs > SYSTEM_LIMITS.dbSlowMs) out.push('db_slow');
  if (s.rssMb > SYSTEM_LIMITS.rssMb) out.push('memory_high');
  if (s.serverErrors24h >= SYSTEM_LIMITS.errors24h) out.push('errors_high');
  if (!s.schedulerEnabled) out.push('scheduler_off');
  if (s.listingsPending >= SYSTEM_LIMITS.listings) out.push('backlog_listings');
  if (s.reportsOpen >= SYSTEM_LIMITS.reports) out.push('backlog_reports');
  if (s.identityPending >= SYSTEM_LIMITS.identity) out.push('backlog_identity');
  return out;
}
