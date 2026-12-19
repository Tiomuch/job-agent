/** Today's date (YYYY-MM-DD) in Kyiv, so "today" does not flip at midnight UTC. */
export function kyivDate(now: Date = new Date()): string {
  for (const timeZone of ["Europe/Kyiv", "Europe/Kiev"]) {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
    } catch {
      /* older ICU only knows the old spelling */
    }
  }
  return now.toISOString().slice(0, 10);
}
