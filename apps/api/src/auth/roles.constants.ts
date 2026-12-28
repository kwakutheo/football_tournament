export const systemRoles = {
  superAdmin: 'SUPER_ADMIN',
  committeeAdmin: 'COMMITTEE_ADMIN',
  resultRecorder: 'RESULT_RECORDER',
  liveReporter: 'LIVE_REPORTER'
} as const;

export const administratorRoles = [systemRoles.superAdmin, systemRoles.committeeAdmin];
export const resultEntryRoles = [systemRoles.superAdmin, systemRoles.committeeAdmin, systemRoles.resultRecorder];
export const liveEventRoles = [...resultEntryRoles, systemRoles.liveReporter];
