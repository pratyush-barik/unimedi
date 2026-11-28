"use client";

import { useState, useEffect, useCallback } from "react";
import { UserQuery } from "@/lib/types";

type AdminSessionInfo = {
  userId: string;
  profileId?: string;
  fullName: string;
  roleLabel: string;
};

type DoctorItem = {
  id: string;
  email: string;
  full_name: string;
  phone?: string;
  speciality: string;
  license_number?: string;
  hospital_affiliation?: string;
  created_at: string;
};

type Stats = {
  patients: number;
  doctors: number;
  appointments: number;
  consultations: number;
  activeConsents: number;
  pendingQueries: number;
  activeOtps: number;
};

type HealthInfo = {
  databaseConnected: boolean;
  latencyMs: number;
  smtpConfigured: boolean;
  cronConfigured: boolean;
  sessionSecretConfigured?: boolean;
  checkedAt: string;
};

type MonitoringData = {
  runtime: {
    uptimeSeconds: number;
    memoryRssMb: number;
    heapUsedMb: number;
    nodeVersion: string;
    env: string;
  };
  appointmentBreakdown: Record<string, number>;
  appointmentTypes: Record<string, number>;
  consentBreakdown: Record<string, number>;
  queryBreakdown: Record<string, number>;
};

type PatientDirectoryItem = {
  id: string;
  ref_code: string;
  full_name: string;
  masked_email: string;
  masked_phone: string;
  is_active: boolean;
  profile_complete: boolean;
  appointment_count: number;
  created_at: string;
};

type AppointmentItem = {
  id: string;
  patient_name: string;
  patient_email_masked: string;
  doctor_name: string;
  appointment_date: string;
  time_slot: string;
  type: string;
  status: string;
};

type AuditLogItem = {
  id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  resource_type: string;
  metadata?: Record<string, any>;
  created_at: string;
};

type AdminAccountItem = {
  user_id: string;
  full_name: string;
  role_label: string;
  is_active: boolean;
  last_login_at?: string | null;
  created_at: string;
};

export default function AdminPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [currentAdmin, setCurrentAdmin] = useState<AdminSessionInfo | null>(null);

  // Login state
  const [userIdInput, setUserIdInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Navigation & data
  const [activeTab, setActiveTab] = useState<
    "overview" | "doctors" | "patients" | "appointments" | "queries" | "system"
  >("overview");
  const [stats, setStats] = useState<Stats>({
    patients: 0,
    doctors: 0,
    appointments: 0,
    consultations: 0,
    activeConsents: 0,
    pendingQueries: 0,
    activeOtps: 0,
  });
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [monitoring, setMonitoring] = useState<MonitoringData | null>(null);
  const [patientsDirectory, setPatientsDirectory] = useState<PatientDirectoryItem[]>([]);
  const [patientSearch, setPatientSearch] = useState("");
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [queries, setQueries] = useState<UserQuery[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccountItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    text: string;
    type: "success" | "error";
  } | null>(null);

  // Doctor Modal / Form
  const [editingDoctor, setEditingDoctor] = useState<DoctorItem | null>(null);
  const [showAddDoctor, setShowAddDoctor] = useState(false);
  const [docName, setDocName] = useState("");
  const [docEmail, setDocEmail] = useState("");
  const [docPhone, setDocPhone] = useState("");
  const [docSpeciality, setDocSpeciality] = useState("General Physician");
  const [docLicense, setDocLicense] = useState("");
  const [docHospital, setDocHospital] = useState("UniMedi Health Centre");

  // Query Response Modal
  const [selectedQuery, setSelectedQuery] = useState<UserQuery | null>(null);
  const [queryStatus, setQueryStatus] = useState<"pending" | "in_review" | "resolved">("pending");
  const [adminReply, setAdminReply] = useState("");

  // Admin Account Management Modal
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [newAdminId, setNewAdminId] = useState("");
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [resetPasswordTarget, setResetPasswordTarget] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState("");

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [opsRes, docsRes, queriesRes] = await Promise.all([
        fetch("/api/admin/operations"),
        fetch("/api/admin/doctors"),
        fetch("/api/admin/queries"),
      ]);

      if (opsRes.status === 401) {
        setCurrentAdmin(null);
        return;
      }

      const [opsData, docsData, queriesData] = await Promise.all([
        opsRes.json(),
        docsRes.json(),
        queriesRes.json(),
      ]);

      if (opsData.success) {
        setStats(opsData.stats);
        setHealth(opsData.health);
        setMonitoring(opsData.monitoring || null);
        setPatientsDirectory(opsData.patientsDirectory || []);
        setAppointments(opsData.recentAppointments || []);
        setAuditLogs(opsData.recentAuditLogs || []);
        setAdminAccounts(opsData.adminAccounts || []);
      }
      if (docsData.success) {
        setDoctors(docsData.doctors || []);
      }
      if (queriesData.success) {
        setQueries(queriesData.queries || []);
      }
    } catch (e) {
      console.error("Failed to load admin data:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/session")
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated && data.admin) {
          setCurrentAdmin(data.admin);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingSession(false));
  }, []);

  useEffect(() => {
    if (currentAdmin) {
      loadAllAdminData();
    }
  }, [currentAdmin, loadAllAdminData]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: userIdInput.trim(),
          password: passwordInput,
        }),
      });

      const data = await res.json();
      if (data.success && data.admin) {
        setCurrentAdmin(data.admin);
        setPasswordInput("");
      } else {
        setAuthError(data.message || "Invalid credentials.");
      }
    } catch {
      setAuthError("Failed to authenticate with server.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setCurrentAdmin(null);
    setActionMessage(null);
  };

  const runSystemAction = async (action: string, extraBody: Record<string, any> = {}) => {
    setActionMessage(null);
    try {
      const res = await fetch("/api/admin/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extraBody }),
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage({ text: data.message, type: "success" });
        await loadAllAdminData();
      } else {
        setActionMessage({ text: data.message || "Action failed.", type: "error" });
      }
    } catch {
      setActionMessage({ text: "Network error running operation.", type: "error" });
    }
  };

  const resetDocForm = () => {
    setDocName("");
    setDocEmail("");
    setDocPhone("");
    setDocSpeciality("General Physician");
    setDocLicense("");
    setDocHospital("UniMedi Health Centre");
  };

  const openEditDoctor = (doc: DoctorItem) => {
    setEditingDoctor(doc);
    setShowAddDoctor(false);
    setDocName(doc.full_name);
    setDocEmail(doc.email);
    setDocPhone(doc.phone || "");
    setDocSpeciality(doc.speciality);
    setDocLicense(doc.license_number || "");
    setDocHospital(doc.hospital_affiliation || "");
  };

  const handleSaveDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionMessage(null);

    try {
      if (editingDoctor) {
        const res = await fetch("/api/admin/doctors", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editingDoctor.id,
            full_name: docName,
            phone: docPhone,
            speciality: docSpeciality,
            license_number: docLicense,
            hospital_affiliation: docHospital,
          }),
        });
        const data = await res.json();
        if (data.success) {
          setActionMessage({ text: "Doctor updated successfully.", type: "success" });
          setEditingDoctor(null);
          await loadAllAdminData();
        } else {
          setActionMessage({ text: data.message || "Failed to update.", type: "error" });
        }
      } else {
        const res = await fetch("/api/admin/doctors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: docName,
            email: docEmail,
            phone: docPhone,
            speciality: docSpeciality,
            license_number: docLicense,
            hospital_affiliation: docHospital,
          }),
        });
        const data = await res.json();
        if (data.success) {
          setActionMessage({ text: "New doctor registered successfully.", type: "success" });
          setShowAddDoctor(false);
          resetDocForm();
          await loadAllAdminData();
        } else {
          setActionMessage({ text: data.message || "Failed to add doctor.", type: "error" });
        }
      }
    } catch {
      setActionMessage({ text: "Operation failed.", type: "error" });
    }
  };

  const handleDeleteDoctor = async (docId: string) => {
    if (!confirm("Are you sure you want to remove this doctor from the registry?")) return;
    try {
      const res = await fetch(`/api/admin/doctors?id=${docId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        setActionMessage({ text: "Doctor removed.", type: "success" });
        await loadAllAdminData();
      }
    } catch {
      setActionMessage({ text: "Failed to delete doctor.", type: "error" });
    }
  };

  const handleUpdateQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQuery) return;
    try {
      const res = await fetch("/api/admin/queries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedQuery.id,
          status: queryStatus,
          admin_response: adminReply,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setActionMessage({ text: "Query response saved.", type: "success" });
        setSelectedQuery(null);
        await loadAllAdminData();
      }
    } catch {
      setActionMessage({ text: "Failed to update query.", type: "error" });
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSystemAction("create_admin_account", {
      newUserId: newAdminId,
      fullName: newAdminName,
      password: newAdminPassword,
    });
    setShowAddAdmin(false);
    setNewAdminId("");
    setNewAdminName("");
    setNewAdminPassword("");
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordTarget) return;
    await runSystemAction("update_admin_account", {
      targetUserId: resetPasswordTarget,
      newPassword: resetPasswordValue,
    });
    setResetPasswordTarget(null);
    setResetPasswordValue("");
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <p className="text-indigo-400 text-sm font-semibold animate-pulse">
          Verifying admin session...
        </p>
      </div>
    );
  }

  // LOGIN SCREEN
  if (!currentAdmin) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6">
        <div className="bg-slate-800 w-full max-w-md rounded-3xl p-8 border border-slate-700 shadow-2xl">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-indigo-500/20 text-indigo-400 rounded-2xl flex items-center justify-center mx-auto mb-4 text-2xl font-bold">
              🛡️
            </div>
            <h1 className="text-2xl font-extrabold text-white tracking-tight">
              UniMedi System Admin
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Sign in with your individual Admin User ID &amp; password
            </p>
          </div>

          {authError && (
            <p className="text-xs text-rose-400 bg-rose-500/10 p-3 rounded-xl border border-rose-500/20 mb-4 font-semibold text-center">
              {authError}
            </p>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                Admin User ID
              </label>
              <input
                type="text"
                placeholder="Enter Admin User ID"
                value={userIdInput}
                onChange={(e) => setUserIdInput(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white font-mono focus:border-indigo-500 outline-none"
                autoFocus
                required
              />
              <p className="text-[11px] text-slate-400 mt-1.5">
                e.g. 1/23/SET/BCS/540
              </p>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <input
                type="password"
                placeholder="Enter password..."
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white focus:border-indigo-500 outline-none"
                required
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-800 text-white font-bold py-3.5 rounded-xl transition text-sm shadow-lg shadow-indigo-600/30"
            >
              {authLoading ? "Signing in..." : "Authenticate & Access"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50/70 via-slate-50 to-blue-100/60 p-6 md:p-8">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6 sm:p-8 mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-xl font-bold">
              🛡️
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900">
                UniMedi Admin &amp; Operations Console
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Signed in as{" "}
                <span className="font-bold text-indigo-700">{currentAdmin.fullName}</span>{" "}
                <span className="font-mono bg-slate-100 px-2 py-0.5 rounded-md text-slate-700">
                  {currentAdmin.userId}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={loadAllAdminData}
              disabled={loading}
              className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold px-4 py-2.5 rounded-xl text-xs transition"
            >
              {loading ? "Refreshing..." : "Refresh Data"}
            </button>
            <button
              onClick={handleLogout}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-4 py-2.5 rounded-xl text-xs transition"
            >
              Sign Out
            </button>
          </div>
        </div>

        {actionMessage && (
          <div
            className={`p-4 rounded-2xl text-xs font-semibold mb-6 border ${
              actionMessage.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-rose-50 text-rose-800 border-rose-200"
            }`}
          >
            {actionMessage.text}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border border-slate-200 mb-6 bg-white/80 backdrop-blur-sm p-1.5 rounded-2xl shadow-xs">
          {[
            { id: "overview", label: "Web Monitoring" },
            { id: "doctors", label: `Doctors (${doctors.length})` },
            { id: "patients", label: `Patients (${patientsDirectory.length})` },
            { id: "appointments", label: `Appointments (${appointments.length})` },
            { id: "queries", label: `Helpdesk (${queries.length})` },
            { id: "system", label: "System Control & Admins" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex-1 min-w-[140px] py-2.5 px-3 text-xs font-bold rounded-xl transition ${
                activeTab === tab.id
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: MONITORING & OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3.5">
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Patients</span>
                <span className="text-2xl font-black text-indigo-600 mt-1 block">{stats.patients}</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Doctors</span>
                <span className="text-2xl font-black text-emerald-600 mt-1 block">{stats.doctors}</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Bookings</span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">{stats.appointments}</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Consults</span>
                <span className="text-2xl font-black text-purple-600 mt-1 block">{stats.consultations}</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Active Consents</span>
                <span className="text-2xl font-black text-amber-600 mt-1 block">{stats.activeConsents}</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Open Queries</span>
                <span className="text-2xl font-black text-rose-600 mt-1 block">{stats.pendingQueries}</span>
              </div>
              <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
                <span className="text-[10px] font-bold text-slate-400 uppercase block">Active OTPs</span>
                <span className="text-2xl font-black text-cyan-600 mt-1 block">{stats.activeOtps}</span>
              </div>
            </div>

            {/* Live Service Health */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Live System Health</h2>
                  <p className="text-xs text-slate-500">
                    Real-time connectivity &amp; operational telemetry
                  </p>
                </div>
                {health && (
                  <span className="text-[11px] font-mono text-slate-400">
                    Last checked: {new Date(health.checkedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>
              <div className="grid sm:grid-cols-4 gap-4 text-xs font-semibold">
                <div className="p-4 bg-emerald-50 text-emerald-800 rounded-2xl border border-emerald-200">
                  ✓ Database: {health?.databaseConnected ? "Connected" : "Checking..."} (
                  {health?.latencyMs ?? "-"} ms)
                </div>
                <div
                  className={`p-4 rounded-2xl border ${
                    health?.smtpConfigured
                      ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {health?.smtpConfigured
                    ? "✓ OTP Mailer: Gmail SMTP Configured"
                    : "⚠ OTP Mailer: Check EMAIL_USER / EMAIL_PASS"}
                </div>
                <div className="p-4 bg-blue-50 text-blue-800 rounded-2xl border border-blue-200">
                  ✓ Daily Keep-Alive Cron: Active
                </div>
                <div className="p-4 bg-purple-50 text-purple-800 rounded-2xl border border-purple-200">
                  ✓ Runtime: {monitoring?.runtime.env || "node"} ({monitoring?.runtime.memoryRssMb ?? "-"} MB RSS)
                </div>
              </div>
            </div>

            {/* Web Monitoring & Breakdown Dashboards */}
            {monitoring && (
              <div className="grid lg:grid-cols-3 gap-6">
                {/* Appointments Status Breakdown */}
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="text-sm font-bold text-slate-900">Appointments Pipeline</h3>
                    <span className="text-[11px] font-mono text-slate-400">
                      Total: {stats.appointments}
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {Object.entries(monitoring.appointmentBreakdown).map(([status, count]) => {
                      const pct =
                        stats.appointments > 0
                          ? Math.round((count / stats.appointments) * 100)
                          : 0;
                      return (
                        <div key={status}>
                          <div className="flex justify-between mb-1">
                            <span className="capitalize font-semibold text-slate-700">
                              {status.replace("_", " ")}
                            </span>
                            <span className="font-mono text-slate-500">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-indigo-600 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
                    <span>Online: <b>{monitoring.appointmentTypes.online_booking || 0}</b></span>
                    <span>Walk-in QR: <b>{monitoring.appointmentTypes.walk_in_qr || 0}</b></span>
                  </div>
                </div>

                {/* Consent & Zero-Trust Security Telemetry */}
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">Consent &amp; Security Telemetry</h3>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-100">
                      <span className="text-[10px] font-bold text-emerald-700 uppercase block">Granted</span>
                      <span className="text-xl font-black text-emerald-900">
                        {monitoring.consentBreakdown.granted || 0}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Expired</span>
                      <span className="text-xl font-black text-slate-800">
                        {monitoring.consentBreakdown.expired || 0}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-100">
                      <span className="text-[10px] font-bold text-rose-700 uppercase block">Revoked</span>
                      <span className="text-xl font-black text-rose-900">
                        {monitoring.consentBreakdown.revoked || 0}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-100">
                      <span className="text-[10px] font-bold text-amber-700 uppercase block">Requested</span>
                      <span className="text-xl font-black text-amber-900">
                        {monitoring.consentBreakdown.requested || 0}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    All patient clinical records require an active, non-expired consent token.
                  </p>
                </div>

                {/* Server Runtime & Helpdesk SLA */}
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">Server Runtime &amp; Support SLA</h3>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                      <span className="text-slate-500">Node.js Runtime</span>
                      <span className="font-mono font-bold text-slate-800">
                        {monitoring.runtime.nodeVersion}
                      </span>
                    </div>
                    <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                      <span className="text-slate-500">Worker Uptime</span>
                      <span className="font-mono font-bold text-slate-800">
                        {Math.floor(monitoring.runtime.uptimeSeconds / 60)}m{" "}
                        {monitoring.runtime.uptimeSeconds % 60}s
                      </span>
                    </div>
                    <div className="flex justify-between p-2.5 bg-slate-50 rounded-xl">
                      <span className="text-slate-500">Heap / RSS Memory</span>
                      <span className="font-mono font-bold text-slate-800">
                        {monitoring.runtime.heapUsedMb} / {monitoring.runtime.memoryRssMb} MB
                      </span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
                    <span>Pending: <b>{monitoring.queryBreakdown.pending || 0}</b></span>
                    <span>In Review: <b>{monitoring.queryBreakdown.in_review || 0}</b></span>
                    <span>Resolved: <b>{monitoring.queryBreakdown.resolved || 0}</b></span>
                  </div>
                </div>
              </div>
            )}

            {/* Recent Audit Activity */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Recent Admin Audit Log</h2>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No audit events recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 font-mono font-bold text-[10px]">
                          {log.action}
                        </span>
                        <span className="font-bold text-slate-800">
                          {log.metadata?.admin_user_id || log.actor_name}
                        </span>
                        <span className="text-slate-500">on {log.resource_type}</span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DOCTOR REGISTRY */}
        {activeTab === "doctors" && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold text-slate-900">Registered Medical Doctors</h2>
              <button
                onClick={() => {
                  resetDocForm();
                  setEditingDoctor(null);
                  setShowAddDoctor(true);
                }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xs transition"
              >
                + Register New Doctor
              </button>
            </div>

            {(showAddDoctor || editingDoctor) && (
              <div className="bg-white rounded-3xl border-2 border-indigo-500 p-6 shadow-xl space-y-4">
                <h3 className="font-bold text-slate-900 text-base">
                  {editingDoctor ? `Edit Dr. ${editingDoctor.full_name}` : "Register New Doctor"}
                </h3>
                <form onSubmit={handleSaveDoctor} className="grid sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={docName}
                      onChange={(e) => setDocName(e.target.value)}
                      placeholder="Dr. Jane Smith"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Email * (Login)</label>
                    <input
                      type="email"
                      required
                      disabled={Boolean(editingDoctor)}
                      value={docEmail}
                      onChange={(e) => setDocEmail(e.target.value)}
                      placeholder="doctor@gmail.com"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Phone</label>
                    <input
                      type="tel"
                      value={docPhone}
                      onChange={(e) => setDocPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Speciality *</label>
                    <input
                      type="text"
                      required
                      value={docSpeciality}
                      onChange={(e) => setDocSpeciality(e.target.value)}
                      placeholder="Cardiology, General Physician, ENT..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">License #</label>
                    <input
                      type="text"
                      value={docLicense}
                      onChange={(e) => setDocLicense(e.target.value)}
                      placeholder="MCI-12345"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Hospital Affiliation</label>
                    <input
                      type="text"
                      value={docHospital}
                      onChange={(e) => setDocHospital(e.target.value)}
                      placeholder="UniMedi Campus Clinic"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                  <div className="sm:col-span-2 flex gap-3 pt-2">
                    <button
                      type="submit"
                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 px-6 rounded-xl transition"
                    >
                      {editingDoctor ? "Update Doctor" : "Create Doctor"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddDoctor(false);
                        setEditingDoctor(null);
                      }}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2.5 px-6 rounded-xl transition"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            )}

            <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="px-6 py-3 text-left">Doctor</th>
                      <th className="px-6 py-3 text-left">Speciality</th>
                      <th className="px-6 py-3 text-left">Hospital</th>
                      <th className="px-6 py-3 text-left">License #</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doctors.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-50/60">
                        <td className="px-6 py-3.5">
                          <p className="font-bold text-slate-900">{doc.full_name}</p>
                          <p className="text-slate-400 font-mono text-[11px]">{doc.email}</p>
                        </td>
                        <td className="px-6 py-3.5 font-semibold text-indigo-700">{doc.speciality}</td>
                        <td className="px-6 py-3.5 text-slate-600">{doc.hospital_affiliation || "-"}</td>
                        <td className="px-6 py-3.5 font-mono text-slate-500">{doc.license_number || "-"}</td>
                        <td className="px-6 py-3.5 text-right space-x-3">
                          <button
                            onClick={() => openEditDoctor(doc)}
                            className="text-indigo-600 hover:text-indigo-900 font-bold"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteDoctor(doc.id)}
                            className="text-rose-600 hover:text-rose-900 font-bold"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PRIVACY-PRESERVING PATIENT CHECK */}
        {activeTab === "patients" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Patient Account Verification</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Verify account status and registration completeness without accessing protected medical records
                </p>
              </div>
              <input
                type="text"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Search by name or PAT-code..."
                className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs w-full sm:w-64 outline-none focus:border-indigo-500"
              />
            </div>

            <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 font-medium">
              🔒 <b>Privacy Shield Active:</b> Clinical vitals, diagnoses, prescriptions, blood group, DOB,
              addresses, and Aadhaar hashes are strictly hidden from administrators and never sent to this dashboard.
            </div>

            <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="px-6 py-3 text-left">Ref ID</th>
                      <th className="px-6 py-3 text-left">Patient Name</th>
                      <th className="px-6 py-3 text-left">Masked Contact</th>
                      <th className="px-6 py-3 text-left">Profile Setup</th>
                      <th className="px-6 py-3 text-left">Bookings</th>
                      <th className="px-6 py-3 text-left">Account</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {patientsDirectory
                      .filter((p) => {
                        const q = patientSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          p.full_name.toLowerCase().includes(q) ||
                          p.ref_code.toLowerCase().includes(q)
                        );
                      })
                      .map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/60">
                          <td className="px-6 py-3.5 font-mono text-[11px] font-bold text-slate-600">
                            {p.ref_code}
                          </td>
                          <td className="px-6 py-3.5 font-bold text-slate-900">{p.full_name}</td>
                          <td className="px-6 py-3.5 font-mono text-[11px] text-slate-500">
                            <div>{p.masked_email}</div>
                            <div>{p.masked_phone}</div>
                          </td>
                          <td className="px-6 py-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                p.profile_complete
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {p.profile_complete ? "Complete" : "Incomplete"}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 font-mono text-slate-700">
                            {p.appointment_count}
                          </td>
                          <td className="px-6 py-3.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                p.is_active
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {p.is_active ? "Active" : "Suspended"}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-right">
                            <button
                              onClick={() =>
                                runSystemAction("toggle_patient_active", {
                                  patientId: p.id,
                                  isActive: !p.is_active,
                                })
                              }
                              className={`font-bold ${
                                p.is_active
                                  ? "text-rose-600 hover:text-rose-900"
                                  : "text-emerald-600 hover:text-emerald-900"
                              }`}
                            >
                              {p.is_active ? "Suspend" : "Activate"}
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: APPOINTMENTS MONITOR */}
        {activeTab === "appointments" && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold text-slate-900">Recent Appointments Monitor</h2>
            <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="px-6 py-3 text-left">Patient</th>
                      <th className="px-6 py-3 text-left">Doctor</th>
                      <th className="px-6 py-3 text-left">Schedule</th>
                      <th className="px-6 py-3 text-left">Status</th>
                      <th className="px-6 py-3 text-right">Admin Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {appointments.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-10 text-center text-slate-500">
                          No appointments found.
                        </td>
                      </tr>
                    ) : (
                      appointments.map((apt) => (
                        <tr key={apt.id} className="hover:bg-slate-50/60">
                          <td className="px-6 py-3.5">
                            <p className="font-bold text-slate-900">{apt.patient_name}</p>
                            <p className="text-[11px] font-mono text-slate-400">{apt.patient_email_masked}</p>
                          </td>
                          <td className="px-6 py-3.5 font-semibold text-slate-700">{apt.doctor_name}</td>
                          <td className="px-6 py-3.5 font-mono text-slate-600">
                            {apt.appointment_date} • {apt.time_slot}
                          </td>
                          <td className="px-6 py-3.5">
                            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                              {apt.status}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 text-right space-x-2">
                            {apt.status !== "confirmed" && apt.status !== "completed" && (
                              <button
                                onClick={() =>
                                  runSystemAction("update_appointment_status", {
                                    appointmentId: apt.id,
                                    status: "confirmed",
                                  })
                                }
                                className="text-emerald-600 hover:text-emerald-800 font-bold"
                              >
                                Confirm
                              </button>
                            )}
                            {apt.status !== "cancelled" && apt.status !== "completed" && (
                              <button
                                onClick={() =>
                                  runSystemAction("update_appointment_status", {
                                    appointmentId: apt.id,
                                    status: "cancelled",
                                  })
                                }
                                className="text-rose-600 hover:text-rose-800 font-bold"
                              >
                                Cancel
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: USER QUERIES HELPDESK */}
        {activeTab === "queries" && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold text-slate-900">Patient &amp; User Support Inquiries</h2>

            {selectedQuery && (
              <div className="bg-white rounded-3xl border-2 border-indigo-500 p-6 shadow-xl space-y-4">
                <div className="flex justify-between items-start">
                  <div>
                    <h3 className="font-bold text-slate-900 text-base">{selectedQuery.subject}</h3>
                    <p className="text-xs text-slate-500">
                      From: <b>{selectedQuery.name}</b> ({selectedQuery.email}) • Role: {selectedQuery.role}
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedQuery(null)}
                    className="text-slate-400 hover:text-slate-600 font-bold text-xs"
                  >
                    ✕ Close
                  </button>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-xl text-xs text-slate-800 border border-slate-200">
                  <p className="font-bold text-slate-400 text-[10px] uppercase mb-1">User Message:</p>
                  {selectedQuery.message}
                </div>

                <form onSubmit={handleUpdateQuery} className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Update Status</label>
                    <select
                      value={queryStatus}
                      onChange={(e) => setQueryStatus(e.target.value as any)}
                      className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-semibold"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_review">In Review</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Admin Response</label>
                    <textarea
                      rows={3}
                      value={adminReply}
                      onChange={(e) => setAdminReply(e.target.value)}
                      placeholder="Write response or actions taken..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                  <button
                    type="submit"
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2.5 px-6 rounded-xl transition"
                  >
                    Save Query Update
                  </button>
                </form>
              </div>
            )}

            {queries.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-12 text-center text-slate-500">
                No user queries received yet.
              </div>
            ) : (
              <div className="space-y-3">
                {queries.map((q) => (
                  <div
                    key={q.id}
                    className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            q.status === "resolved"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : q.status === "in_review"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {q.status}
                        </span>
                        <h4 className="font-bold text-slate-900 text-sm">{q.subject}</h4>
                      </div>
                      <p className="text-xs text-slate-500">
                        {q.name} ({q.email}) • {new Date(q.created_at).toLocaleDateString()}
                      </p>
                      <p className="text-xs text-slate-700 mt-2 line-clamp-1">{q.message}</p>
                    </div>
                    <button
                      onClick={() => {
                        setSelectedQuery(q);
                        setQueryStatus(q.status as any);
                        setAdminReply(q.admin_response || "");
                      }}
                      className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs px-4 py-2 rounded-xl transition"
                    >
                      Review &amp; Reply &rarr;
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: SYSTEM CONTROL & ADMINS */}
        {activeTab === "system" && (
          <div className="space-y-6">
            {/* Operational Controls */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8">
              <h2 className="text-lg font-bold text-slate-900 mb-1">System Control Operations</h2>
              <p className="text-xs text-slate-500 mb-5">
                Execute maintenance tasks and live diagnostics across Supabase and auth tables
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => runSystemAction("ping_db")}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition"
                >
                  Run Database Ping Check
                </button>
                <button
                  onClick={() => runSystemAction("purge_expired_otps")}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition"
                >
                  Purge Expired OTPs ({stats.activeOtps} in table)
                </button>
                <button
                  onClick={() => runSystemAction("expire_stale_consents")}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition"
                >
                  Expire Stale Consent Sessions
                </button>
              </div>
            </div>

            {/* Admin Accounts Manager */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 space-y-5">
              <div className="flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Admin Accounts</h2>
                  <p className="text-xs text-slate-500">
                    Individual administrator accounts with separate audit trails
                  </p>
                </div>
                <button
                  onClick={() => setShowAddAdmin(!showAddAdmin)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition"
                >
                  + Add Admin
                </button>
              </div>

              {showAddAdmin && (
                <form
                  onSubmit={handleCreateAdmin}
                  className="grid sm:grid-cols-3 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="User ID (e.g. 1/23/SET/BCS/560)"
                    value={newAdminId}
                    onChange={(e) => setNewAdminId(e.target.value)}
                    className="bg-white border border-slate-200 rounded-xl p-2.5 font-mono"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    className="bg-white border border-slate-200 rounded-xl p-2.5"
                  />
                  <div className="flex gap-2">
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Password (min 6 chars)"
                      value={newAdminPassword}
                      onChange={(e) => setNewAdminPassword(e.target.value)}
                      className="flex-1 bg-white border border-slate-200 rounded-xl p-2.5"
                    />
                    <button
                      type="submit"
                      className="bg-indigo-600 text-white font-bold px-4 rounded-xl"
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              {resetPasswordTarget && (
                <form
                  onSubmit={handleResetPassword}
                  className="flex flex-wrap items-center gap-3 p-4 bg-indigo-50 rounded-2xl border border-indigo-200 text-xs"
                >
                  <span className="font-bold text-indigo-900">
                    Reset password for <code className="font-mono">{resetPasswordTarget}</code>:
                  </span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="New password (min 6 chars)"
                    value={resetPasswordValue}
                    onChange={(e) => setResetPasswordValue(e.target.value)}
                    className="bg-white border border-indigo-200 rounded-xl px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="bg-indigo-600 text-white font-bold px-4 py-2 rounded-xl"
                  >
                    Update Password
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetPasswordTarget(null)}
                    className="text-slate-600 font-semibold px-3 py-2"
                  >
                    Cancel
                  </button>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3 text-left">User ID</th>
                      <th className="px-4 py-3 text-left">Name</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-left">Last Login</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminAccounts.map((adm) => (
                      <tr key={adm.user_id}>
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">{adm.user_id}</td>
                        <td className="px-4 py-3 text-slate-700">{adm.full_name}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              adm.is_active
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {adm.is_active ? "Active" : "Disabled"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500">
                          {adm.last_login_at
                            ? new Date(adm.last_login_at).toLocaleString()
                            : "Never"}
                        </td>
                        <td className="px-4 py-3 text-right space-x-3">
                          <button
                            onClick={() => {
                              setResetPasswordTarget(adm.user_id);
                              setResetPasswordValue("");
                            }}
                            className="text-indigo-600 hover:text-indigo-900 font-bold"
                          >
                            Reset Password
                          </button>
                          {adm.user_id !== currentAdmin.userId && (
                            <button
                              onClick={() =>
                                runSystemAction("update_admin_account", {
                                  targetUserId: adm.user_id,
                                  isActive: !adm.is_active,
                                })
                              }
                              className="text-slate-600 hover:text-slate-900 font-bold"
                            >
                              {adm.is_active ? "Disable" : "Enable"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
