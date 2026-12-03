/** Only the most recent async operation may publish state. */
export function createRequestSequence() {
  let latest = 0;
  return {
    next: () => ++latest,
    isCurrent: (request: number) => request === latest,
    current: () => latest,
  };
}
