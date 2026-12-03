import type { Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { config } from "../config/env.js";
import { supabase } from "../services/supabase.service.js";
import { errorResponse } from "../utils/response.js";

const FALLBACK_ADMIN_EMAIL_SALT = "df9c3db69e2a27c946d691268a3637c2";
const FALLBACK_ADMIN_EMAIL_HASH =
  "adfc77100d85f0427899a93fad1759e03cb5ee9dbec711ff5770406dbfbd18160ce480512993c89c08427272d1f8fe3f0b47edccc02421788d93e8c76b443a23";
const FALLBACK_ADMIN_PASS_SALT = "91dc292081b3907b6f5dccddadc72647";
const FALLBACK_ADMIN_PASS_HASH =
  "b20df43e273c101946d3756904b032a7ff2779e627f72ae6360204676321783c5b90e96840afc1bbb4db3710aa003d0cd42dd0dea62a11771359938275dc27b1";

const ADMIN_SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

function safeEqualText(a: string, b: string): boolean {
  const hash = (val: string) => crypto.createHash("sha256").update(val, "utf8").digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
}

function verifyScrypt(input: string, salt: string, expectedHex: string): boolean {
  const derived = crypto.scryptSync(input, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

/**
 * Verifies admin email & password against configured env vars or salted scrypt digests.
 */
export function verifyAdminCredentials(email: string, password: string): boolean {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return false;

  if (config.adminEmail && config.adminPassword) {
    return safeEqualText(normalizedEmail, config.adminEmail) && safeEqualText(password, config.adminPassword);
  }

  return (
    verifyScrypt(normalizedEmail, FALLBACK_ADMIN_EMAIL_SALT, FALLBACK_ADMIN_EMAIL_HASH) &&
    verifyScrypt(password, FALLBACK_ADMIN_PASS_SALT, FALLBACK_ADMIN_PASS_HASH)
  );
}

/**
 * Issues a short-lived HMAC-SHA256 signed session token for authenticated admins.
 */
export function issueAdminSessionToken(): { token: string; expiresInSec: number } {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ role: "admin", iat: nowSec, exp: nowSec + ADMIN_SESSION_TTL_SEC }),
    "utf8",
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", config.adminSessionSecret)
    .update(payload)
    .digest("base64url");
  return { token: `apex_sess.${payload}.${sig}`, expiresInSec: ADMIN_SESSION_TTL_SEC };
}

/**
 * Verifies an HMAC-SHA256 signed admin session token.
 */
export function verifyAdminSessionToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "apex_sess") return false;
  const [, payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", config.adminSessionSecret)
    .update(payload)
    .digest("base64url");
  if (!safeEqualText(sig, expectedSig)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const nowSec = Math.floor(Date.now() / 1000);
    return parsed?.role === "admin" && typeof parsed?.exp === "number" && parsed.exp > nowSec;
  } catch {
    return false;
  }
}

export async function authenticateAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || (req.headers["x-admin-key"] as string);

  if (!authHeader) {
    return errorResponse(res, "Unauthorized: Administrative access requires authentication", 401);
  }

  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return errorResponse(res, "Unauthorized: Missing administrative credentials", 401);
  }

  // 1. Verify signed admin session token
  if (verifyAdminSessionToken(token)) {
    return next();
  }

  // 2. Verify against configured ADMIN_API_KEY using timing-safe comparison
  const adminKey = config.adminApiKey || config.cronSecret;
  if (adminKey && adminKey.length > 0 && safeEqualText(token, adminKey)) {
    return next();
  }

  // 2. Verify as Supabase Auth JWT
  try {
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (!authErr && user) {
      // Check if user has admin role in public.user_roles
      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (roleRow) {
        (req as any).user = user;
        return next();
      }
    }
  } catch {}

  return errorResponse(res, "Forbidden: Invalid administrative credentials or insufficient role", 403);
}

export function authenticateCron(req: Request, res: Response, next: NextFunction) {
  if (!config.cronSecret) {
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return errorResponse(res, "Unauthorized", 401);
  }

  const match = /^Bearer ([^\s,]+)$/.exec(authHeader);
  const token = match?.[1];

  if (!token) {
    return errorResponse(res, "Unauthorized", 401);
  }

  const digest = (value: string) =>
    crypto.createHash("sha256").update(value, "utf8").digest();

  const tokenDigest = digest(token);
  const secretDigest = digest(config.cronSecret);

  if (!crypto.timingSafeEqual(tokenDigest, secretDigest)) {
    return errorResponse(res, "Unauthorized", 401);
  }

  next();
}
