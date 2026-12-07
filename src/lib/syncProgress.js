const listeners = new Set();
let current = null;

// { label, done, total, unit } — total omitted means the work has no known size yet.
export function reportSyncProgress(next) {
  current = next;
  listeners.forEach((listener) => listener(current));
}

export function clearSyncProgress() {
  current = null;
  listeners.forEach((listener) => listener(null));
}

export function getSyncProgress() {
  return current;
}

export function subscribeSyncProgress(handler) {
  listeners.add(handler);
  handler(current);
  return () => listeners.delete(handler);
}