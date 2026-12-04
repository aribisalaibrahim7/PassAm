/**
 * Verifies real end-to-end reachability to the PassAm server.
 * `navigator.onLine` can report true on captive portals or dead Wi-Fi,
 * so the sync engine probes `HEAD /api/v1/health`.
 */
export async function probeServerReachability(timeoutMs = 4000): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!navigator.onLine) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch("/api/v1/health", {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
