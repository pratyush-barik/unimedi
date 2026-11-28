import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase";
import {
  ADMIN_COOKIE_OPTIONS,
  getMasterAdminSecret,
  logAdminAudit,
  signAdminSessionToken,
  verifyAdminPassword,
} from "@/lib/adminAuth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { userId, password, secret } = body;

    const cookieStore = await cookies();

    // Mode A: Individual Admin User ID + Password
    if (userId !== undefined || password !== undefined) {
      const cleanUserId = String(userId || "").trim();
      const cleanPassword = String(password || "");

      if (!cleanUserId || !cleanPassword) {
        return Response.json(
          { success: false, message: "Admin User ID and password are required." },
          { status: 400 }
        );
      }

      const { data: adminRow, error } = await supabaseAdmin
        .from("admin_accounts")
        .select("*")
        .eq("user_id", cleanUserId)
        .maybeSingle();

      if (error || !adminRow) {
        return Response.json(
          { success: false, message: "Invalid Admin User ID or password." },
          { status: 401 }
        );
      }

      if (!adminRow.is_active) {
        return Response.json(
          { success: false, message: "This admin account is deactivated." },
          { status: 403 }
        );
      }

      const valid = verifyAdminPassword(cleanPassword, adminRow.password_hash);
      if (!valid) {
        return Response.json(
          { success: false, message: "Invalid Admin User ID or password." },
          { status: 401 }
        );
      }

      await supabaseAdmin
        .from("admin_accounts")
        .update({ last_login_at: new Date().toISOString() })
        .eq("user_id", adminRow.user_id);

      const sessionPayload = {
        userId: adminRow.user_id,
        profileId: adminRow.profile_id || undefined,
        fullName: adminRow.full_name,
        roleLabel: adminRow.role_label || "System Admin",
      };

      const token = signAdminSessionToken(sessionPayload);
      cookieStore.set(ADMIN_COOKIE_OPTIONS.name, token, ADMIN_COOKIE_OPTIONS);

      await logAdminAudit(adminRow.profile_id, "ADMIN_LOGIN", "admin_accounts", adminRow.profile_id, {
        admin_user_id: adminRow.user_id,
      });

      return Response.json({
        success: true,
        message: "Admin authentication successful.",
        admin: sessionPayload,
      });
    }

    // Mode B: Legacy Master Passkey
    if (!secret || secret !== getMasterAdminSecret()) {
      return Response.json(
        { success: false, message: "Invalid admin passkey." },
        { status: 401 }
      );
    }

    const masterPayload = {
      userId: "MASTER_ADMIN",
      fullName: "Master Admin",
      roleLabel: "Root Passkey",
    };

    const token = signAdminSessionToken(masterPayload);
    cookieStore.set(ADMIN_COOKIE_OPTIONS.name, token, ADMIN_COOKIE_OPTIONS);

    return Response.json({
      success: true,
      message: "Admin authentication successful.",
      admin: masterPayload,
    });
  } catch (error: any) {
    console.error("Admin verify error:", error);
    return Response.json(
      { success: false, message: "Authentication failed." },
      { status: 500 }
    );
  }
}
