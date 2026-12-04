import { describe, expect, it } from "vitest";
import { buildGoogleCalendarSessionUrl, generateStudyPlanIcs } from "@/lib/calendar/ics";

describe("RFC 5545 .ics calendar generator", () => {
  it("emits valid VCALENDAR with stable UIDs, CRLF, escaping, and VALARM", () => {
    const ics = generateStudyPlanIcs("WAEC Sprint, Batch 1", [
      {
        id: "sess-123",
        title: "Maths; Quadratics, Part 1",
        sessionType: "study",
        startsAt: "2026-12-10T17:00:00.000Z",
        endsAt: "2026-12-10T18:00:00.000Z",
        notes: "Review line 1\nReview line 2",
      },
    ]);

    expect(ics).toContain("\r\n");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("UID:passam-session-sess-123@passam.app");
    expect(ics).toContain("DTSTART:20261210T170000Z");
    expect(ics).toContain("DTEND:20261210T180000Z");
    expect(ics).toContain("SUMMARY:Maths\\; Quadratics\\, Part 1");
    expect(ics).toContain("DESCRIPTION:Review line 1\\nReview line 2");
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("TRIGGER:-PT15M");
  });

  it("builds a properly encoded Google Calendar template URL", () => {
    const url = buildGoogleCalendarSessionUrl({
      id: "sess-1",
      title: "CSC 301: Deadlocks",
      sessionType: "study",
      startsAt: "2026-12-10T17:00:00.000Z",
      endsAt: "2026-12-10T18:00:00.000Z",
    });

    expect(url).toContain("https://calendar.google.com/calendar/render?action=TEMPLATE");
    expect(url).toContain("dates=20261210T170000Z/20261210T180000Z");
    expect(url).toContain("CSC%20301%3A%20Deadlocks");
  });
});
