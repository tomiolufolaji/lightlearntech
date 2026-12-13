// Admin authentication. Nothing secret ever reaches the browser:
// - the access code lives only in an environment variable (plain, or better, as a scrypt hash);
// - the session is an HMAC-signed token in an HttpOnly, Secure, SameSite=Strict cookie;
// - failed attempts are counted per visitor and site-wide, with temporary lockouts.
import crypto from "node:crypto";

const SESSION_HOURS = 8;
const PER_IP = { max: 5, windowMs: 15 * 60e3, lockMs: 15 * 60e3 };
const GLOBAL = { max: 30, windowMs: 60 * 60e3, lockMs: 15 * 60e3 };

export function getSecret(env) {
  const s = env.SESSION_SECRET || "";
  if (s.length < 32) throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters.");
  return s;
}

// ---------- Access code ----------
// ADMIN_ACCESS_CODE_HASH format: scrypt$<salt base64>$<hash base64>  (make one with `npm run cms:hash`)
export function hashAccessCode(code, salt = crypto.randomBytes(16)) {
  const hash = crypto.scryptSync(String(code), salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyAccessCode(input, env) {
  const code = String(input ?? "");
  if (!code || code.length > 200) return false;
  if (env.ADMIN_ACCESS_CODE_HASH) {
    const [alg, salt, hash] = env.ADMIN_ACCESS_CODE_HASH.split("$");
    if (alg !== "scrypt" || !salt || !hash) throw new Error("ADMIN_ACCESS_CODE_HASH is not in the expected format.");
    const expected = Buffer.from(hash, "base64");
    const got = crypto.scryptSync(code, Buffer.from(salt, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(got, expected);
  }
  if (env.ADMIN_ACCESS_CODE) {
    // Compare fixed-length digests so the comparison takes the same time whatever is typed.
    const key = getSecret(env);
    const a = crypto.createHmac("sha256", key).update(code).digest();
    const b = crypto.createHmac("sha256", key).update(env.ADMIN_ACCESS_CODE).digest();
    return crypto.timingSafeEqual(a, b);
  }
  throw new Error("No admin access code is configured (set ADMIN_ACCESS_CODE_HASH or ADMIN_ACCESS_CODE).");
}

// ---------- Sessions ----------
const b64u = (buf) => Buffer.from(buf).toString("base64url");

export function createSession(env) {
  const now = Date.now();
  const payload = b64u(JSON.stringify({ sub: "admin", iat: now, exp: now + SESSION_HOURS * 3600e3, n: crypto.randomBytes(8).toString("hex") }));
  const sig = b64u(crypto.createHmac("sha256", getSecret(env)).update(payload).digest());
  return { token: `${payload}.${sig}`, maxAge: SESSION_HOURS * 3600 };
}

export function verifySession(token, env) {
  if (typeof token !== "string" || token.length > 500) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", getSecret(env)).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.sub !== "admin" || typeof data.exp !== "number" || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export function cookieName(secure) {
  // The __Host- prefix makes the browser refuse the cookie unless it is Secure, host-only and Path=/.
  return secure ? "__Host-llt_admin" : "llt_admin";
}

export function sessionCookie(token, maxAge, secure) {
  return [`${cookieName(secure)}=${token}`, "Path=/", "HttpOnly", "SameSite=Strict", `Max-Age=${maxAge}`, secure ? "Secure" : ""]
    .filter(Boolean).join("; ");
}

export function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

// ---------- Brute-force protection ----------
// kv: { get(key) → object|null, set(key, object) }
function bucket(rec, now, cfg) {
  if (!rec || now - rec.first > cfg.windowMs) return { fails: 0, first: now, lockedUntil: rec?.lockedUntil || 0 };
  return rec;
}

export async function loginBlocked(kv, ip) {
  const now = Date.now();
  const [a, g] = await Promise.all([kv.get(`ip:${ip}`), kv.get("global")]);
  const until = Math.max(a?.lockedUntil || 0, g?.lockedUntil || 0);
  return until > now ? Math.ceil((until - now) / 60e3) : 0;
}

export async function recordFailure(kv, ip) {
  const now = Date.now();
  const a = bucket(await kv.get(`ip:${ip}`), now, PER_IP);
  a.fails += 1;
  if (a.fails >= PER_IP.max) { a.lockedUntil = now + PER_IP.lockMs; a.fails = 0; a.first = now; }
  const g = bucket(await kv.get("global"), now, GLOBAL);
  g.fails += 1;
  if (g.fails >= GLOBAL.max) { g.lockedUntil = now + GLOBAL.lockMs; g.fails = 0; g.first = now; }
  await Promise.all([kv.set(`ip:${ip}`, a), kv.set("global", g)]);
}

export async function clearFailures(kv, ip) {
  await kv.set(`ip:${ip}`, { fails: 0, first: Date.now(), lockedUntil: 0 });
}
