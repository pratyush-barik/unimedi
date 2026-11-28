import crypto from "crypto";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase";

export const ADMIN_COOKIE_NAME = "unimedi_admin_session";
const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours
const FALLBACK_ADMIN_SECRET = "unimedi_admin_super_secret_key_2026_9b83a21e4f";
const FALLBACK_SESSION_SECRET =
  "unimedi_secure_session_secret_f92c8928a30f40dcb76e23971946ec39d5203fa0e620584284d720b080b06b29";

export type AdminSessionPayload = {
  userId: string;
  profileId?: string;
  fullName: string;
  roleLabel: string;
  exp: number;
};

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || FALLBACK_SESSION_SECRET;
}

export function getMasterAdminSecret(): string {
  return process.env.ADMIN_SECRET || FALLBACK_ADMIN_SECRET;
}

export function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyAdminPassword(password: string, storedHash: string): boolean {
  try {
    const [salt, key] = storedHash.split(":");
    if (!salt || !key) return false;
    const keyBuf = Buffer.from(key, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str: string): string {
  let s = str.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Buffer.from(s, "base64").toString("utf-8");
}

export function signAdminSessionToken(
  payload: Omit<AdminSessionPayload, "exp">
): string {
  const fullPayload: AdminSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SECONDS,
  };
  const encoded = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(token: string): AdminSessionPayload | null {
  try {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;

    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(encoded)
      .digest("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload = JSON.parse(base64UrlDecode(encoded)) as AdminSessionPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export const ADMIN_COOKIE_OPTIONS = {
  name: ADMIN_COOKIE_NAME,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: ADMIN_SESSION_TTL_SECONDS,
};

export async function verifyAdminRequest(req: Request): Promise<{
  authenticated: boolean;
  admin?: AdminSessionPayload;
}> {
  // 1. Check httpOnly admin session cookie
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    if (token) {
      const payload = verifyAdminSessionToken(token);
      if (payload) {
        return { authenticated: true, admin: payload };
      }
    }
  } catch {}

  // 2. Fallback: x-admin-secret header (Master Passkey)
  const headerSecret = req.headers.get("x-admin-secret");
  if (headerSecret && headerSecret === getMasterAdminSecret()) {
    return {
      authenticated: true,
      admin: {
        userId: "MASTER_ADMIN",
        fullName: "Master Admin",
        roleLabel: "Root Passkey",
        exp: Math.floor(Date.now() / 1000) + 3600,
      },
    };
  }

  return { authenticated: false };
}

export async function logAdminAudit(
  actorProfileId: string | undefined,
  action: string,
  resourceType: string,
  resourceId?: string,
  metadata: Record<string, any> = {}
) {
  if (!actorProfileId) return;
  try {
    await supabaseAdmin.from("audit_logs").insert([
      {
        actor_id: actorProfileId,
        action,
        resource_type: resourceType,
        resource_id: resourceId || actorProfileId,
        metadata,
      },
    ]);
  } catch (err) {
    console.warn("[adminAuth] Failed to write audit_logs:", err);
  }
}
