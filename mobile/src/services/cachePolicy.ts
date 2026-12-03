interface CacheRecord {
  sizeBytes: number;
  lastPlayedAt: number;
  offline: boolean;
}

export function isCompleteFile(actual: number, expected: number) {
  return Number.isFinite(actual) && actual > 0 && (!(expected > 0) || actual === expected);
}

/** Only automatic cache contributes to the cap, never intentional offline downloads. */
export function selectAutomaticEvictions(index: Record<string, CacheRecord>, limitBytes: number) {
  const oldest = Object.entries(index).filter(([, entry]) => !entry.offline)
    .sort(([, left], [, right]) => left.lastPlayedAt - right.lastPlayedAt);
  let usedBytes = oldest.reduce((total, [, entry]) => total + entry.sizeBytes, 0);
  const evicted: string[] = [];
  for (const [id, entry] of oldest) {
    if (usedBytes <= limitBytes) break;
    evicted.push(id);
    usedBytes -= entry.sizeBytes;
  }
  return evicted;
}
