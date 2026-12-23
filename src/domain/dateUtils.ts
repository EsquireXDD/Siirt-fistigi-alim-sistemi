/**
 * Local timezone (TR / browser local) YYYY-MM-DD date helper.
 * Avoids UTC midnight drift (00:00-02:59 in UTC+3 returning yesterday's date)
 * and avoids frozen startup dates when a scale terminal stays open overnight.
 */
export function getLocalTodayDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

let idCounter = 0;

/**
 * Collision-safe unique ID generator (safe even for multiple operations in the same millisecond).
 */
export function createUniqueId(prefix: string): string {
  idCounter = (idCounter + 1) % 100000;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now()}-${String(idCounter).padStart(5, '0')}-${rand}`;
}
