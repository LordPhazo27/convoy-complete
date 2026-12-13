import { getStore } from "@netlify/blobs";

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => ALPHA[b % ALPHA.length]).join("");
const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join("");
const TY = ["sedan", "suv", "truck", "van", "moto", "ev"];
const CAP = { free: 1, plus: 3, family: 8 };
const TIERS = Object.keys(CAP);
const str = (s, n) => String(s == null ? "" : s).trim().slice(0, n);
const num = (v, lo, hi) => (typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? v : null);
const cleanCars = (a, tier) => (Array.isArray(a) ? a : []).slice(0, CAP[tier]).map(c => ({
  id: str(c && c.id, 12) || rnd(6), name: str(c && c.name, 30) || "Vehicle",
  type: TY.includes(c && c.type) ? c.type : "sedan",
  color: /^#[0-9a-f]{6}$/i.test(c && c.color) ? c.color : "#0e7a5f"
}));
const newMember = (name, role, tier, status, th) => {
  const cars = [{ id: rnd(6), name: "My car", type: "sedan", color: "#0e7a5f" }];
  return { id: rnd(8), name, role, tier, status, sharing: false, lat: null, lon: null, speed: 0, ts: 0, cars, car: cars[0].id, th };
};
// What other members may see. Location is only ever returned for active members who have sharing on.
const pub = m => {
  const live = m.status === "active" && m.sharing && m.lat != null;
  return {
    id: m.id, name: m.name, role: m.role, tier: m.tier, status: m.status,
    sharing: !!(m.sharing && m.status === "active"),
    lat: live ? m.lat : null, lon: live ? m.lon : null, speed: live ? m.speed : 0, ts: m.ts,
    driving: !!(live && Date.now() - m.ts < 120000 && m.speed >= 4.5),
    car: m.car, cars: m.cars, demo: false
  };
};
const view = (c, me) => ({ code: c.code, circle: c.name, ownerId: c.ownerId, meId: me.id, members: c.members.map(pub) });

export default async req => {
  if (req.method !== "POST") return J({ error: "POST only" }, 405);
  let b; try { b = await req.json(); } catch { return J({ error: "Bad request" }, 400); }
  const p = new URL(req.url).pathname.split("/").pop();
  const st = getStore({ name: "convoy", consistency: "strong" });

  if (p === "create") {
    const name = str(b.name, 30); if (!name) return J({ error: "Enter your name" }, 400);
    const code = rnd(6), token = rnd(32);
    const m = newMember(name, "owner", "family", "active", await sha(token));
    const c = { code, name: str(b.circle, 40) || "Circle", ownerId: m.id, members: [m], created: Date.now() };
    await st.setJSON(code, c);
    return J({ ...view(c, m), token });
  }

  const code = str(b.code, 12).toLowerCase();
  const c = code ? await st.get(code, { type: "json" }) : null;
  if (!c) return J({ error: "Circle not found" }, 404);

  if (p === "join") {
    const name = str(b.name, 30); if (!name) return J({ error: "Enter your name" }, 400);
    if (c.members.length >= 25) return J({ error: "This circle is full" }, 400);
    const token = rnd(32);
    const m = newMember(name, "member", "free", "pending", await sha(token));
    c.members.push(m); await st.setJSON(code, c);
    return J({ ...view(c, m), token });
  }

  const th = await sha(str(b.token, 64));
  const me = c.members.find(m => m.th === th);
  if (!me) return J({ error: "Not a member" }, 401);

  if (p === "leave") {
    if (me.role === "owner") await st.delete(code);
    else { c.members = c.members.filter(m => m !== me); await st.setJSON(code, c); }
    return J({ ok: 1 });
  }

  if (p === "sync") {
    const u = b.me || {};
    if (me.status === "active") {
      if (typeof u.sharing === "boolean") me.sharing = u.sharing;
      if (!me.sharing) { me.lat = me.lon = null; me.speed = 0; }
      else {
        const la = num(u.lat, -90, 90), lo = num(u.lon, -180, 180);
        if (la != null && lo != null) { me.lat = la; me.lon = lo; me.speed = num(u.speed, 0, 120) || 0; me.ts = Date.now(); }
      }
      if (Array.isArray(u.cars)) me.cars = cleanCars(u.cars, me.tier);
      if (typeof u.car === "string" && me.cars.some(x => x.id === u.car)) me.car = u.car;
      if (!me.cars.some(x => x.id === me.car)) me.car = me.cars[0] ? me.cars[0].id : null;
    } else { me.sharing = false; me.lat = me.lon = null; me.speed = 0; }

    if (me.role === "owner" && Array.isArray(b.ops)) {
      for (const o of b.ops.slice(0, 20)) {
        const t = c.members.find(m => m.id === o.id);
        if (!t || (t.role === "owner" && o.op !== "tier")) continue;
        if (o.op === "tier" && TIERS.includes(o.tier)) { t.tier = o.tier; t.cars = cleanCars(t.cars, t.tier); if (!t.cars.some(x => x.id === t.car)) t.car = t.cars[0] ? t.cars[0].id : null; }
        else if (o.op === "suspend") { t.status = "suspended"; t.sharing = false; t.lat = t.lon = null; t.speed = 0; }
        else if (o.op === "restore" && t.status === "suspended") t.status = "active";
        else if (o.op === "accept" && t.status === "pending") t.status = "active";
        else if (o.op === "remove") c.members = c.members.filter(m => m !== t);
      }
    }
    await st.setJSON(code, c);
    return J(view(c, me));
  }
  return J({ error: "Unknown endpoint" }, 404);
};

export const config = { path: "/api/*" };
