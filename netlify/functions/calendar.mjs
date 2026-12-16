// North Star client portal · calendar feed for Google Calendar, Apple Calendar or Outlook.
// GET /api/calendar?c=CLIENT_ID&k=FEED_KEY  → text/calendar
// The feed key is a long random code shown to signed-in people in the portal's Calendar tab.
// Consultants can replace it from Settings if a link is ever shared by mistake.
import { getStore } from "@netlify/blobs";
import { timingSafeEqual } from "node:crypto";

const TZ = "America/Chicago";
const VTZ = [
  "BEGIN:VTIMEZONE", `TZID:${TZ}`,
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0600", "TZOFFSETTO:-0500", "TZNAME:CDT", "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:-0500", "TZOFFSETTO:-0600", "TZNAME:CST", "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
  "END:VTIMEZONE",
];
const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const d8 = (d) => String(d).replace(/-/g, "");
const t6 = (t) => String(t || "00:00").replace(":", "") + "00";
const nextDay = (d) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
// Fold long lines at 74 octets, as the calendar format requires.
const fold = (line) => { const out = []; let s = line; while (Buffer.byteLength(s) > 74) { let n = 74; while (Buffer.byteLength(s.slice(0, n)) > 74) n--; out.push(s.slice(0, n)); s = " " + s.slice(n); } out.push(s); return out.join("\r\n"); };

export default async (req) => {
  const url = new URL(req.url);
  const c = url.searchParams.get("c") || "";
  const k = url.searchParams.get("k") || "";
  const nf = () => new Response("Not found", { status: 404 });
  if (!/^[\w-]{1,40}$/.test(c) || k.length < 10) return nf();
  const s = getStore({ name: "northstar-portal", consistency: "strong" });
  const doc = await s.get(`doc-${c}`, { type: "json" });
  if (!doc || !doc.feedKey || doc.feedKey.length !== k.length || !timingSafeEqual(Buffer.from(doc.feedKey), Buffer.from(k))) return nf();
  const clients = (await s.get("clients", { type: "json" })) || [];
  const name = (clients.find((x) => x.id === c) || {}).name || "Client";
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//North Star Sports Consultants//Client Portal//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc("North Star · " + name)}`, `X-WR-TIMEZONE:${TZ}`, "REFRESH-INTERVAL;VALUE=DURATION:PT4H", ...VTZ];
  for (const e of doc.events || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    L.push("BEGIN:VEVENT", `UID:${c}-${e.id}@northstarsportsconsultants.com`, `DTSTAMP:${stamp}`);
    if (e.start) {
      L.push(`DTSTART;TZID=${TZ}:${d8(e.date)}T${t6(e.start)}`, `DTEND;TZID=${TZ}:${d8(e.date)}T${t6(e.end || e.start)}`);
    } else {
      L.push(`DTSTART;VALUE=DATE:${d8(e.date)}`, `DTEND;VALUE=DATE:${d8(nextDay(e.date))}`);
    }
    L.push(`SUMMARY:${esc(e.title)}`);
    if (e.location) L.push(`LOCATION:${esc(e.location)}`);
    if (e.notes) L.push(`DESCRIPTION:${esc(e.notes)}`);
    L.push("END:VEVENT");
  }
  for (const d of doc.deadlines || []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.due)) continue;
    L.push("BEGIN:VEVENT", `UID:${c}-due-${d.id}@northstarsportsconsultants.com`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d8(d.due)}`, `DTEND;VALUE=DATE:${d8(nextDay(d.due))}`,
      `SUMMARY:${esc("Due: " + d.title)}`, `DESCRIPTION:${esc(d.guidance || "")}`, "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return new Response(L.map(fold).join("\r\n") + "\r\n", {
    headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store", "content-disposition": `inline; filename="northstar-${c}.ics"` },
  });
};

export const config = { path: "/api/calendar" };
