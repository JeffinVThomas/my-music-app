/** Coalesce rapid manual skips, even when a cached track loads immediately. */
export function createManualSkipGate(cooldownMs = 400, now = Date.now) {
  let active: symbol | null = null;
  let lastStart = -Infinity;
  return {
    async run(action: () => Promise<void>) {
      const start = now();
      if (active !== null || start - lastStart < cooldownMs) return;
      const lease = Symbol();
      active = lease;
      lastStart = start;
      try {
        await action();
      } finally {
        if (active === lease) active = null;
      }
    },
    reset() {
      active = null;
      lastStart = -Infinity;
    },
  };
}

/** Expo events are queued across the bridge; ignore stale and duplicate endings. */
export function createPlaybackEventGuard() {
  let advanced = false;
  let reportedError = false;
  return {
    reset() {
      advanced = reportedError = false;
    },
    claimEnd(eventPosition: number, livePosition: number, duration: number) {
      if (advanced || reportedError || ![eventPosition, livePosition, duration].every(Number.isFinite) || duration <= 0) {
        return false;
      }
      const threshold = duration - Math.min(duration / 2, 0.75);
      if (eventPosition < threshold || livePosition < threshold) return false;
      advanced = true;
      return true;
    },
    claimError() {
      if (reportedError) return false;
      reportedError = true;
      return true;
    },
  };
}

/** Keep Android's Media3 session timeline at a single item; MusicContext owns its queue. */
export function selectNativeWindow<T>(
  sources: T[],
  startIndex: number,
  supportsMultipleTracks: boolean,
): { sources: T[]; index: number } {
  const index = Math.max(0, Math.min(startIndex, sources.length - 1));
  return supportsMultipleTracks || sources.length === 0
    ? { sources, index }
    : { sources: [sources[index]], index: 0 };
}
