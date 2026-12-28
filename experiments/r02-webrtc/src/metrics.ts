export function zero() {
  return {
    http: 0,
    upgrades: 0,
    wsIn: 0,
    wsOut: 0,
    rowsRead: 0,
    rowsWritten: 0,
    alarmSets: 0,
    alarms: 0,
    boots: 0,
    restored: 0,
    deleted: 0,
    closed: 0,
  };
}
export type Counts = ReturnType<typeof zero>;
