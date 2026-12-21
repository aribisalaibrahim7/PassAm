export interface IcsSessionInput {
  id: string;
  title: string;
  sessionType: string;
  startsAt: string;
  endsAt: string;
  notes?: string;
  leadMinutes?: number;
}

function formatIcsUtc(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Generates an RFC 5545 compliant `.ics` calendar file with stable UIDs
 * so re-importing updates existing events instead of duplicating them.
 */
export function generateStudyPlanIcs(
  planTitle: string,
  sessions: IcsSessionInput[]
): string {
  const dtStamp = formatIcsUtc(new Date().toISOString());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PassAm//Deterministic Study Planner//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(planTitle)}`,
  ];

  for (const s of sessions) {
    const lead = Number.isFinite(s.leadMinutes) ? Math.max(0, Number(s.leadMinutes)) : 15;
    lines.push(
      "BEGIN:VEVENT",
      `UID:passam-session-${s.id}@passam.app`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatIcsUtc(s.startsAt)}`,
      `DTEND:${formatIcsUtc(s.endsAt)}`,
      `SUMMARY:${escapeIcsText(s.title)}`,
      `DESCRIPTION:${escapeIcsText(s.notes || `${s.sessionType} session via PassAm`)}`,
      "LOCATION:PassAm Offline Study Hub",
      "BEGIN:VALARM",
      `TRIGGER:-PT${lead}M`,
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeIcsText(`Study Time: ${s.title}`)}`,
      "END:VALARM",
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function buildGoogleCalendarSessionUrl(session: IcsSessionInput): string {
  const dates = `${formatIcsUtc(session.startsAt)}/${formatIcsUtc(session.endsAt)}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
    session.title
  )}&dates=${dates}&details=${encodeURIComponent(
    session.notes || "PassAm Study Session"
  )}&location=PassAm+Study+Hub`;
}
