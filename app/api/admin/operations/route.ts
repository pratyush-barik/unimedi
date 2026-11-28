import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase";
import {
  hashAdminPassword,
  logAdminAudit,
  verifyAdminRequest,
} from "@/lib/adminAuth";

export const runtime = "nodejs";

function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "—";
  const [local, domain] = email.split("@");
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}${"*".repeat(Math.min(local.length - 2, 5))}@${domain}`;
}

function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "Not provided";
  const clean = phone.trim();
  if (clean.length <= 4) return "****";
  return `${"*".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

export async function GET(req: Request) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authenticated) {
    return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  try {
    const startMs = Date.now();

    const [
      patientsRoleRes,
      doctorsRes,
      appointmentsRes,
      consultationsRes,
      consentsRes,
      queriesRes,
      otpsRes,
      recentAptsRes,
      auditLogsRes,
      adminsRes,
      allAptsStatusRes,
      allConsentsStatusRes,
      allQueriesStatusRes,
      patientProfilesRes,
      patientMetaRes,
    ] = await Promise.all([
      supabaseAdmin.from("user_roles").select("user_id", { count: "exact" }).eq("role", "patient"),
      supabaseAdmin.from("user_roles").select("*", { count: "exact", head: true }).eq("role", "doctor"),
      supabaseAdmin.from("appointments").select("*", { count: "exact", head: true }),
      supabaseAdmin.from("consultations").select("*", { count: "exact", head: true }),
      supabaseAdmin.from("consultation_consents").select("*", { count: "exact", head: true }).eq("status", "granted"),
      supabaseAdmin.from("user_queries").select("*", { count: "exact", head: true }).neq("status", "resolved"),
      supabaseAdmin.from("auth_otps").select("*", { count: "exact", head: true }),
      supabaseAdmin
        .from("appointments")
        .select("id, patient_id, doctor_id, appointment_date, time_slot, type, status, created_at")
        .order("created_at", { ascending: false })
        .limit(25),
      supabaseAdmin
        .from("audit_logs")
        .select("id, actor_id, action, resource_type, resource_id, metadata, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
      supabaseAdmin
        .from("admin_accounts")
        .select("user_id, profile_id, full_name, role_label, is_active, last_login_at, created_at")
        .order("user_id", { ascending: true }),
      supabaseAdmin.from("appointments").select("status, type, patient_id"),
      supabaseAdmin.from("consultation_consents").select("status"),
      supabaseAdmin.from("user_queries").select("status"),
      supabaseAdmin
        .from("profiles")
        .select("id, full_name, email, phone, is_active, created_at")
        .order("created_at", { ascending: false })
        .limit(100),
      // Only select non-clinical completeness flags; NEVER expose aadhaar_hash, address, dob, allergies, or vitals
      supabaseAdmin.from("patients").select("id, blood_group, gender, date_of_birth"),
    ]);

    const latencyMs = Date.now() - startMs;

    // Resolve profile names for recent appointments & audit logs
    const aptRows = (recentAptsRes.data || []) as any[];
    const auditRows = (auditLogsRes.data || []) as any[];
    const profileIds = Array.from(
      new Set([
        ...aptRows.map((a) => a.patient_id),
        ...aptRows.map((a) => a.doctor_id),
        ...auditRows.map((l) => l.actor_id),
      ].filter(Boolean))
    );

    const profilesMap = new Map<string, { full_name: string; email: string }>();
    if (profileIds.length > 0) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("id, full_name, email")
        .in("id", profileIds);
      (profiles || []).forEach((p: any) => profilesMap.set(p.id, p));
    }

    const recentAppointments = aptRows.map((a) => ({
      id: a.id,
      appointment_date: a.appointment_date,
      time_slot: a.time_slot,
      type: a.type,
      status: a.status,
      patient_name: profilesMap.get(a.patient_id)?.full_name || "Unknown Patient",
      patient_email_masked: maskEmail(profilesMap.get(a.patient_id)?.email),
      doctor_name: profilesMap.get(a.doctor_id)?.full_name || "Unknown Doctor",
    }));

    const recentAuditLogs = auditRows.map((l) => ({
      ...l,
      actor_name: profilesMap.get(l.actor_id)?.full_name || "System",
      actor_email: profilesMap.get(l.actor_id)?.email || "",
    }));

    // Monitoring Breakdowns
    const allApts = (allAptsStatusRes.data || []) as any[];
    const appointmentBreakdown: Record<string, number> = {
      pending: 0,
      confirmed: 0,
      in_consultation: 0,
      completed: 0,
      cancelled: 0,
      no_show: 0,
    };
    const appointmentTypes: Record<string, number> = { online_booking: 0, walk_in_qr: 0 };
    const aptCountByPatient = new Map<string, number>();

    for (const row of allApts) {
      if (row.status in appointmentBreakdown) appointmentBreakdown[row.status]++;
      if (row.type in appointmentTypes) appointmentTypes[row.type]++;
      if (row.patient_id) {
        aptCountByPatient.set(row.patient_id, (aptCountByPatient.get(row.patient_id) || 0) + 1);
      }
    }

    const consentBreakdown: Record<string, number> = {
      granted: 0,
      revoked: 0,
      expired: 0,
      requested: 0,
    };
    for (const c of (allConsentsStatusRes.data || []) as any[]) {
      if (c.status in consentBreakdown) consentBreakdown[c.status]++;
    }

    const queryBreakdown: Record<string, number> = { pending: 0, in_review: 0, resolved: 0 };
    for (const q of (allQueriesStatusRes.data || []) as any[]) {
      if (q.status in queryBreakdown) queryBreakdown[q.status]++;
    }

    // Privacy-Preserving Patient Directory
    const patientRoleIds = new Set((patientsRoleRes.data || []).map((r: any) => r.user_id));
    const patientMetaMap = new Map<string, any>();
    for (const pm of (patientMetaRes.data || []) as any[]) {
      patientMetaMap.set(pm.id, pm);
    }

    const patientsDirectory = ((patientProfilesRes.data || []) as any[])
      .filter((p) => patientRoleIds.has(p.id) || patientMetaMap.has(p.id))
      .map((p) => {
        const meta = patientMetaMap.get(p.id);
        const profileComplete = Boolean(meta?.blood_group && meta?.gender && meta?.date_of_birth);
        return {
          id: p.id,
          ref_code: `PAT-${String(p.id).slice(0, 8).toUpperCase()}`,
          full_name: p.full_name,
          masked_email: maskEmail(p.email),
          masked_phone: maskPhone(p.phone),
          is_active: p.is_active,
          profile_complete: profileComplete,
          appointment_count: aptCountByPatient.get(p.id) || 0,
          created_at: p.created_at,
        };
      });

    const mem = process.memoryUsage();

    return Response.json({
      success: true,
      stats: {
        patients: patientsRoleRes.count || 0,
        doctors: doctorsRes.count || 0,
        appointments: appointmentsRes.count || 0,
        consultations: consultationsRes.count || 0,
        activeConsents: consentsRes.count || 0,
        pendingQueries: queriesRes.count || 0,
        activeOtps: otpsRes.count || 0,
      },
      health: {
        databaseConnected: !patientsRoleRes.error,
        latencyMs,
        smtpConfigured: Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS),
        cronConfigured: true,
        sessionSecretConfigured: Boolean(process.env.SESSION_SECRET),
        checkedAt: new Date().toISOString(),
      },
      monitoring: {
        runtime: {
          uptimeSeconds: Math.floor(process.uptime()),
          memoryRssMb: Math.round(mem.rss / 1024 / 1024),
          heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
          nodeVersion: process.version,
          env: process.env.NODE_ENV || "development",
        },
        appointmentBreakdown,
        appointmentTypes,
        consentBreakdown,
        queryBreakdown,
      },
      patientsDirectory,
      recentAppointments,
      recentAuditLogs,
      adminAccounts: adminsRes.data || [],
    });
  } catch (error: any) {
    console.error("Admin operations GET error:", error);
    return Response.json({ success: false, message: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await verifyAdminRequest(req);
  if (!auth.authenticated) {
    return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action } = body;

    if (action === "ping_db") {
      const start = Date.now();
      const { error } = await supabaseAdmin
        .from("profiles")
        .select("*", { count: "exact", head: true });
      const latencyMs = Date.now() - start;

      if (error) throw error;

      await logAdminAudit(auth.admin?.profileId, "PING_DB", "system", undefined, {
        admin_user_id: auth.admin?.userId,
        latency_ms: latencyMs,
      });

      return Response.json({
        success: true,
        message: `Database ping successful (${latencyMs} ms).`,
        latencyMs,
      });
    }

    if (action === "purge_expired_otps") {
      const nowIso = new Date().toISOString();
      const { data: deleted, error } = await supabaseAdmin
        .from("auth_otps")
        .delete()
        .lt("expires_at", nowIso)
        .select("email");

      if (error) throw error;
      const removed = deleted?.length || 0;

      await logAdminAudit(auth.admin?.profileId, "PURGE_EXPIRED_OTPS", "auth_otps", undefined, {
        admin_user_id: auth.admin?.userId,
        removed_count: removed,
      });

      return Response.json({
        success: true,
        message: `Purged ${removed} expired OTP record(s).`,
      });
    }

    if (action === "expire_stale_consents") {
      const nowIso = new Date().toISOString();
      const { data: updated, error } = await supabaseAdmin
        .from("consultation_consents")
        .update({ status: "expired" })
        .eq("status", "granted")
        .lt("expires_at", nowIso)
        .select("id");

      if (error) throw error;
      const count = updated?.length || 0;

      await logAdminAudit(
        auth.admin?.profileId,
        "EXPIRE_STALE_CONSENTS",
        "consultation_consents",
        undefined,
        { admin_user_id: auth.admin?.userId, expired_count: count }
      );

      return Response.json({
        success: true,
        message: `Marked ${count} stale consent session(s) as expired.`,
      });
    }

    if (action === "update_appointment_status") {
      const { appointmentId, status } = body;
      const validStatuses = ["pending", "confirmed", "in_consultation", "completed", "cancelled", "no_show"];
      if (!appointmentId || !validStatuses.includes(status)) {
        return Response.json(
          { success: false, message: "Valid appointmentId and status are required." },
          { status: 400 }
        );
      }

      const { error } = await supabaseAdmin
        .from("appointments")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", appointmentId);

      if (error) throw error;

      await logAdminAudit(
        auth.admin?.profileId,
        "UPDATE_APPOINTMENT_STATUS",
        "appointments",
        appointmentId,
        { admin_user_id: auth.admin?.userId, status }
      );

      return Response.json({
        success: true,
        message: `Appointment status updated to ${status}.`,
      });
    }

    if (action === "toggle_patient_active") {
      const { patientId, isActive } = body;
      if (!patientId || typeof isActive !== "boolean") {
        return Response.json(
          { success: false, message: "patientId and isActive boolean are required." },
          { status: 400 }
        );
      }

      const { error } = await supabaseAdmin
        .from("profiles")
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq("id", patientId);

      if (error) throw error;

      await logAdminAudit(
        auth.admin?.profileId,
        isActive ? "ACTIVATE_PATIENT" : "SUSPEND_PATIENT",
        "profiles",
        patientId,
        { admin_user_id: auth.admin?.userId, is_active: isActive }
      );

      return Response.json({
        success: true,
        message: `Patient account ${isActive ? "activated" : "suspended"}.`,
      });
    }

    if (action === "update_admin_account") {
      const { targetUserId, isActive, newPassword, fullName } = body;
      if (!targetUserId) {
        return Response.json({ success: false, message: "targetUserId is required." }, { status: 400 });
      }

      const updates: Record<string, any> = { updated_at: new Date().toISOString() };
      if (typeof isActive === "boolean") updates.is_active = isActive;
      if (fullName?.trim()) updates.full_name = fullName.trim();
      if (newPassword && String(newPassword).length >= 6) {
        updates.password_hash = hashAdminPassword(String(newPassword));
      }

      const { error } = await supabaseAdmin
        .from("admin_accounts")
        .update(updates)
        .eq("user_id", targetUserId);

      if (error) throw error;

      await logAdminAudit(auth.admin?.profileId, "UPDATE_ADMIN_ACCOUNT", "admin_accounts", undefined, {
        admin_user_id: auth.admin?.userId,
        target_user_id: targetUserId,
        password_changed: Boolean(newPassword),
        is_active: isActive,
      });

      return Response.json({
        success: true,
        message: `Admin account ${targetUserId} updated.`,
      });
    }

    if (action === "create_admin_account") {
      const { newUserId, fullName, password, roleLabel } = body;
      const cleanId = String(newUserId || "").trim();
      const cleanName = String(fullName || "").trim();
      const cleanPass = String(password || "");

      if (!cleanId || !cleanName || cleanPass.length < 6) {
        return Response.json(
          { success: false, message: "User ID, full name, and password (min 6 chars) are required." },
          { status: 400 }
        );
      }

      const emailSlug = cleanId.toLowerCase().replace(/[^a-z0-9]/g, ".");
      const email = `${emailSlug}@admin.unimedi.local`;
      const profileId = crypto.randomUUID();

      const { error: profErr } = await supabaseAdmin.from("profiles").insert([
        {
          id: profileId,
          email,
          full_name: cleanName,
          is_active: true,
        },
      ]);
      if (profErr) throw profErr;

      await supabaseAdmin.from("user_roles").insert([{ user_id: profileId, role: "admin" }]);

      const { error: admErr } = await supabaseAdmin.from("admin_accounts").insert([
        {
          user_id: cleanId,
          profile_id: profileId,
          full_name: cleanName,
          password_hash: hashAdminPassword(cleanPass),
          role_label: roleLabel?.trim() || "System Admin",
          is_active: true,
        },
      ]);
      if (admErr) throw admErr;

      await logAdminAudit(auth.admin?.profileId, "CREATE_ADMIN_ACCOUNT", "admin_accounts", profileId, {
        admin_user_id: auth.admin?.userId,
        created_user_id: cleanId,
      });

      return Response.json({
        success: true,
        message: `Admin ${cleanId} created successfully.`,
      });
    }

    return Response.json({ success: false, message: "Unknown action." }, { status: 400 });
  } catch (error: any) {
    console.error("Admin operations POST error:", error);
    return Response.json({ success: false, message: error.message }, { status: 500 });
  }
}
