// North Star Sports Consultants · client portal API
// Every request signs in with the headers  x-user (name)  and  x-passcode.
//
// GET  /api/portal?action=me                 → { user, clients, users? }
// GET  /api/portal?action=doc&client=ID      → { doc }
// POST /api/portal  { action, ... }          → see the handlers below
//
// Roles
//   consultant  sees and edits every client, manages people and passcodes
//   client      sees only their own organization and can mark chart cells
//
// Data lives in Netlify Blobs (store "northstar-portal"). The first load copies netlify/seed/portal.json.
// OWNER_PASSCODE (Netlify environment variable) always lets Michael Cockroft sign in, so he can set
// everyone else's passcode from the portal's Settings tab.
import { getStore } from "@netlify/blobs";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import seed from "../seed/portal.json";

const OWNER_ID = "michael";
const MARK = /^(x|Late|Missed|N\/A)$/;
const SECTIONS = ["people", "deadlines", "events", "guidance"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

const store = () => getStore({ name: "northstar-portal", consistency: "strong" });

// Read-modify-write with an etag check, retried if someone else saved at the same moment.
async function update(key, fallback, fn) {
  const s = store();
  for (let i = 0; i < 5; i++) {
    const cur = await s.getWithMetadata(key, { type: "json" });
    const data = cur ? cur.data : structuredClone(fallback);
    const out = await fn(data);
    if (JSON.stringify(out).length > 4_000_000) fail(413, "Too large.");
    const cond = !cur ? { onlyIfNew: true } : cur.etag ? { onlyIfMatch: cur.etag } : {};
    const r = await s.setJSON(key, out, cond);
    if (!r || r.modified !== false) return out;
  }
  fail(409, "Someone else is saving right now. Try again.");
}
const read = async (key, fallback) => (await store().get(key, { type: "json" })) ?? structuredClone(fallback);

const hash = (code, salt) => scryptSync(String(code), salt, 32).toString("hex");
const safeEq = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const publicUser = ({ hash: _h, salt: _s, ...u }) => ({ ...u, hasPasscode: !!_h });
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "client";
const clean = (v, n = 200) => String(v ?? "").slice(0, n);
const emptyDoc = () => ({ people: [], deadlines: [], events: [], guidance: [], marks: {}, feedKey: "" });

async function signIn(req) {
  const who = (req.headers.get("x-user") || "").trim().toLowerCase();
  const code = req.headers.get("x-passcode") || "";
  if (!who || !code) fail(401, "Enter your name and passcode.");
  const users = await read("users", seed.users);
  const user = users.find((u) => u.id === who || u.name.toLowerCase() === who);
  const owner = process.env.OWNER_PASSCODE ?? globalThis.Netlify?.env?.get("OWNER_PASSCODE");
  let ok = false;
  if (user && user.id === OWNER_ID && owner && safeEq(code, owner)) ok = true;
  else if (user && user.hash && safeEq(hash(code, user.salt), user.hash)) ok = true;
  if (!ok) { await new Promise((r) => setTimeout(r, 600)); fail(401, "That name and passcode don’t match."); }
  return user;
}

// One-time update for portals first set up with the early sample client ("Lee Picton's organization"):
// renames it to ISLP and swaps the sample plan for the ISLP plan. Logins, passcodes and the calendar link stay.
let migrated = false;
async function migrateISLP() {
  if (migrated) return;
  const s = store();
  const cs = await s.get("clients", { type: "json" });
  if (cs && cs.some((c) => c.id === "picton" && /Picton/.test(c.name))) {
    await update("clients", seed.clients, (list) => list.map((c) => (c.id === "picton" ? { ...c, name: "ISLP" } : c)));
  }
  const d = await s.get("doc-picton", { type: "json" });
  if (d && !d.islpPlan && (d.deadlines || []).some((x) => x.title === "Goals & priorities agreed")) {
    await update("doc-picton", emptyDoc(), (doc) => ({ ...doc, ...structuredClone(seed.docs.islp), marks: {}, feedKey: doc.feedKey, islpPlan: true }));
  }
  await addJeff();
  migrated = true;
}

// One-time update: adds Jeff Dirkin (Full Rosters, paid ads) to the ISLP portal with a login,
// a row on the accountability chart, his ads deadline and an introduction note.
// Runs once; if Jeff is later removed in Settings he is not added back.
async function addJeff() {
  const s = store();
  const done = (await s.get("migrations", { type: "json" })) || {};
  if (done.jeff) return;
  const cs = (await s.get("clients", { type: "json" })) || seed.clients;
  const islp = cs.find((c) => c.name === "ISLP");
  if (islp) {
    const sd = seed.docs.islp;
    const person = sd.people.find((p) => p.id === "jeff-dirkin");
    const ads = sd.deadlines.find((d) => d.id === "d11");
    const note = sd.guidance.find((g) => g.id === "g3");
    const login = seed.users.find((u) => u.id === "jeff-dirkin");
    await update("users", seed.users, (us) => {
      if (!us.some((u) => u.id === "jeff-dirkin" || u.name.toLowerCase() === "jeff dirkin")) us.push({ ...login, client: islp.id });
      return us;
    });
    await update(`doc-${islp.id}`, seed.docs[islp.id] || emptyDoc(), (d) => {
      d.people = d.people || []; d.deadlines = d.deadlines || []; d.guidance = d.guidance || [];
      if (!d.people.some((p) => p.id === "jeff-dirkin")) d.people.push(person);
      if (!d.deadlines.some((x) => x.id === "d11")) d.deadlines.push(ads);
      const spring = d.deadlines.find((x) => x.id === "d6" && /social/i.test(x.title));
      if (spring && Array.isArray(spring.appliesTo) && !spring.appliesTo.includes("jeff-dirkin")) spring.appliesTo.push("jeff-dirkin");
      if (!d.guidance.some((g) => g.id === "g3")) d.guidance.push(note);
      return d;
    });
  }
  await update("migrations", {}, (m) => ({ ...m, jeff: true }));
}

const canSee = (user, clientId) => user.role === "consultant" || user.client === clientId;
const mustConsult = (user) => { if (user.role !== "consultant") fail(403, "Only North Star consultants can do that."); };

async function getDoc(clientId) {
  const fallback = seed.docs[clientId] || emptyDoc();
  let doc = await read(`doc-${clientId}`, fallback);
  if (!doc.feedKey) {
    doc = await update(`doc-${clientId}`, fallback, (d) => { d.feedKey = d.feedKey || randomBytes(18).toString("base64url"); return d; });
  }
  return doc;
}

// Light shape checks so a bad save can't break the page for everyone.
function checkSection(section, value) {
  if (!Array.isArray(value) || value.length > 500) fail(400, "Bad data.");
  const map = {
    people: (p) => ({ id: slug(p.id || p.name), name: clean(p.name, 80), role: clean(p.role, 80) }),
    deadlines: (d) => ({ id: clean(d.id, 40), title: clean(d.title, 140), due: clean(d.due, 10), phase: clean(d.phase, 20),
      guidance: clean(d.guidance, 4000), appliesTo: d.appliesTo === "all" ? "all" : (Array.isArray(d.appliesTo) ? d.appliesTo.map((x) => clean(x, 40)) : "all") }),
    events: (e) => ({ id: clean(e.id, 40), title: clean(e.title, 140), date: clean(e.date, 10), start: clean(e.start, 5), end: clean(e.end, 5),
      type: ["meeting", "event"].includes(e.type) ? e.type : "meeting", location: clean(e.location, 140), notes: clean(e.notes, 2000) }),
    guidance: (g) => ({ id: clean(g.id, 40), date: clean(g.date, 10), by: clean(g.by, 80), title: clean(g.title, 140), body: clean(g.body, 8000) }),
  };
  return value.map(map[section]);
}

export default async (req) => {
  try {
    await migrateISLP();
    const user = await signIn(req);
    const url = new URL(req.url);

    if (req.method === "GET") {
      const action = url.searchParams.get("action");
      if (action === "me") {
        const clients = (await read("clients", seed.clients)).filter((c) => canSee(user, c.id));
        const out = { user: publicUser(user), clients };
        if (user.role === "consultant") out.users = (await read("users", seed.users)).map(publicUser);
        return json(out);
      }
      if (action === "doc") {
        const id = url.searchParams.get("client");
        if (!id || !canSee(user, id)) fail(403, "You don’t have access to that client.");
        return json({ doc: await getDoc(id) });
      }
      fail(400, "Bad request.");
    }

    if (req.method !== "POST") fail(405, "Not allowed.");
    let b;
    try { b = await req.json(); } catch { fail(400, "Bad request."); }

    switch (b.action) {
      case "mark": {
        if (!canSee(user, b.client)) fail(403, "You don’t have access to that client.");
        const key = clean(b.key, 90);
        if (!/^[\w-]{1,40}\|[\w-]{1,40}$/.test(key)) fail(400, "Bad cell.");
        const v = clean(b.value, 10);
        if (v && !MARK.test(v)) fail(400, "Bad value.");
        const doc = await update(`doc-${b.client}`, seed.docs[b.client] || emptyDoc(), (d) => {
          d.marks = d.marks || {};
          if (!v) delete d.marks[key]; else d.marks[key] = { v, by: user.name, at: new Date().toISOString() };
          return d;
        });
        return json({ doc });
      }
      case "setSection": {
        mustConsult(user);
        if (!SECTIONS.includes(b.section)) fail(400, "Bad section.");
        const value = checkSection(b.section, b.value);
        const doc = await update(`doc-${b.client}`, seed.docs[b.client] || emptyDoc(), (d) => { d[b.section] = value; return d; });
        return json({ doc });
      }
      case "resetFeed": {
        mustConsult(user);
        const doc = await update(`doc-${b.client}`, seed.docs[b.client] || emptyDoc(), (d) => { d.feedKey = randomBytes(18).toString("base64url"); return d; });
        return json({ doc });
      }
      case "saveClient": {
        mustConsult(user);
        const name = clean(b.name, 100).trim();
        if (!name) fail(400, "Give the client a name.");
        const clients = await update("clients", seed.clients, (cs) => {
          if (b.id) { const c = cs.find((x) => x.id === b.id); if (!c) fail(404, "No such client."); c.name = name; }
          else { let id = slug(name), n = 2; while (cs.some((x) => x.id === id)) id = `${slug(name)}-${n++}`; cs.push({ id, name }); }
          return cs;
        });
        return json({ clients });
      }
      case "deleteClient": {
        mustConsult(user);
        const clients = await update("clients", seed.clients, (cs) => cs.filter((c) => c.id !== b.id));
        await store().delete(`doc-${b.id}`);
        return json({ clients });
      }
      case "saveUser": {
        mustConsult(user);
        const name = clean(b.name, 80).trim();
        if (!name) fail(400, "Add a name.");
        const role = b.role === "consultant" ? "consultant" : "client";
        if (role === "client" && !b.client) fail(400, "Pick which client this person belongs to.");
        if (b.passcode && String(b.passcode).length < 6) fail(400, "Passcodes need at least 6 characters.");
        const users = await update("users", seed.users, (us) => {
          let u = b.id ? us.find((x) => x.id === b.id) : null;
          if (!u) {
            let id = slug(name), n = 2; while (us.some((x) => x.id === id)) id = `${slug(name)}-${n++}`;
            u = { id }; us.push(u);
          }
          if (us.some((x) => x !== u && x.name.toLowerCase() === name.toLowerCase())) fail(400, "Someone already has that name.");
          Object.assign(u, { name, role, title: clean(b.title, 80), client: role === "client" ? clean(b.client, 40) : null });
          if (u.id === OWNER_ID) { u.role = "consultant"; u.client = null; }
          if (b.passcode) { u.salt = randomBytes(16).toString("hex"); u.hash = hash(b.passcode, u.salt); }
          return us;
        });
        return json({ users: users.map(publicUser) });
      }
      case "deleteUser": {
        mustConsult(user);
        if (b.id === user.id || b.id === OWNER_ID) fail(400, "You can’t remove that person.");
        const users = await update("users", seed.users, (us) => us.filter((u) => u.id !== b.id));
        return json({ users: users.map(publicUser) });
      }
      default:
        fail(400, "Bad request.");
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
};

export const config = { path: "/api/portal" };
