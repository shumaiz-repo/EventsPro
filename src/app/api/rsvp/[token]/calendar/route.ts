import { errors, route } from "@/lib/http";
import { getInvitation } from "@/lib/services/rsvp";

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
const compact = (d: string) => d.replace(/-/g, "");
const next = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Calendar lines may hold at most 75 bytes, so long ones continue on the next line. */
function fold(line: string): string {
  let out = "";
  let bytes = 0;
  for (const ch of line) {
    const n = Buffer.byteLength(ch);
    if (bytes + n > 73) {
      out += "\r\n ";
      bytes = 1;
    }
    out += ch;
    bytes += n;
  }
  return out;
}

// Whole-day entries, because start times are free text ("after Asr", "7 pm").
export const GET = route<{ token: string }>(async (_req, { token }) => {
  const inv = await getInvitation(token);
  if (!inv) throw errors.notFound();
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const parts = inv.parts.filter((p) => p.answer !== "NO" && p.date);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//EventsPro//EN",
    ...parts.flatMap((p) => {
      const date = p.date!;
      return [
        "BEGIN:VEVENT",
        `UID:${p.id}@eventspro`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${compact(date)}`,
        `DTEND;VALUE=DATE:${compact(next(date))}`,
        `SUMMARY:${esc(inv.parts.length > 1 ? `${inv.event.name}: ${p.name}` : inv.event.name)}`,
        ...(p.venue ? [`LOCATION:${esc(p.venue)}`] : []),
        ...(p.startTime ? [`DESCRIPTION:${esc(`Starts: ${p.startTime}`)}`] : []),
        "END:VEVENT",
      ];
    }),
    "END:VCALENDAR",
  ];
  return new Response(lines.map(fold).join("\r\n") + "\r\n", {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="invitation.ics"', "cache-control": "no-store" },
  });
});
