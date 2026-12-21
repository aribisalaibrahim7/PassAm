import type { StudyAlarmItem } from "@/types/database";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a gentle two-note harmonic chime using Web Audio API (no external asset required).
 */
export function playAlarmChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 587.33, start: 0, dur: 0.42 }, // D5
      { freq: 880.0, start: 0.16, dur: 0.65 }, // A5
      { freq: 1174.66, start: 0.36, dur: 0.85 }, // D6
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + n.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.05);
    }
  } catch {
    // Ignore autoplay restrictions before user interaction
  }
}

export function formatTime12Hour(timeOfDay: string): string {
  const [hhStr, mmStr] = timeOfDay.split(":");
  const hh = Number(hhStr);
  const mm = Number(mmStr);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return timeOfDay;
  const suffix = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${suffix}`;
}

/**
 * Checks whether a recurring daily study alarm should fire at `now` (taking leadMinutes into account).
 * Returns a deterministic trigger key so each occurrence fires only once per day.
 */
export function shouldAlarmFireNow(alarm: StudyAlarmItem, now: Date): string | null {
  if (!alarm.enabled) return null;
  const [hhStr, mmStr] = alarm.timeOfDay.split(":");
  const hh = Number(hhStr);
  const mm = Number(mmStr);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;

  const target = new Date(now);
  target.setHours(hh, mm, 0, 0);
  const triggerAt = new Date(target.getTime() - alarm.leadMinutes * 60_000);

  if (!alarm.daysOfWeek.includes(target.getDay())) return null;

  const diffMs = now.getTime() - triggerAt.getTime();
  // Fire inside a 60-second window after trigger time
  if (diffMs >= 0 && diffMs < 60_000) {
    const key = `${target.toISOString().slice(0, 10)}_${alarm.timeOfDay}_${alarm.leadMinutes}`;
    if (alarm.lastTriggeredKey === key) return null;
    return key;
  }
  return null;
}

export function formatDaysSummary(days: number[]): string {
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length === 7) return "Every day";
  if (
    sorted.length === 5 &&
    sorted.join(",") === "1,2,3,4,5"
  ) {
    return "Weekdays";
  }
  if (sorted.length === 2 && sorted.join(",") === "0,6") return "Weekends";
  return sorted.map((d) => labels[d] ?? "").filter(Boolean).join(", ");
}

export function safeInternalHref(href?: string): string {
  if (!href) return "/dashboard";
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  return "/dashboard";
}
