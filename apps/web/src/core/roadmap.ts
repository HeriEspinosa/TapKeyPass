/**
 * Roadmap público. Sin fechas: solo el estado real de cada hito, que se actualiza al cerrar
 * cada fase del plan TapKeyPass 2.0.
 * Autor: Ing. Heri Espinosa
 */

export const ROADMAP_STATUSES = ['shipped', 'building', 'next', 'exploring'] as const;
export type RoadmapStatus = (typeof ROADMAP_STATUSES)[number];

export const ROADMAP_MILESTONE_IDS = [
  'postQuantumChannel',
  'brand',
  'trustedDevices',
  'workspaces',
  'encryptedMailbox',
  'smarterAutofill',
  'passkeys',
  'website',
  'teamsAndPlans',
  'launchAndAudit',
  'safari',
  'mobileAutofill',
] as const;
export type RoadmapMilestoneId = (typeof ROADMAP_MILESTONE_IDS)[number];

export interface RoadmapMilestone {
  readonly id: RoadmapMilestoneId;
  readonly status: RoadmapStatus;
}

export const ROADMAP: readonly RoadmapMilestone[] = [
  { id: 'postQuantumChannel', status: 'shipped' },
  { id: 'brand', status: 'shipped' },
  { id: 'trustedDevices', status: 'shipped' },
  { id: 'workspaces', status: 'shipped' },
  { id: 'encryptedMailbox', status: 'shipped' },
  { id: 'smarterAutofill', status: 'shipped' },
  { id: 'passkeys', status: 'shipped' },
  { id: 'website', status: 'building' },
  { id: 'teamsAndPlans', status: 'building' },
  { id: 'launchAndAudit', status: 'next' },
  { id: 'safari', status: 'exploring' },
  { id: 'mobileAutofill', status: 'exploring' },
];

export function milestonesByStatus(status: RoadmapStatus): readonly RoadmapMilestone[] {
  return ROADMAP.filter((milestone) => milestone.status === status);
}
