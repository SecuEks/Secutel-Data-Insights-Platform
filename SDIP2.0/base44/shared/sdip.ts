const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

// SDIP shared server-side helpers: RBAC enforcement, audit logging, domain validation.
// Used by all backend functions so authorization logic lives in one place.

const ALLOWED_DOMAIN = "secutel.co.za";
const SUPER_ADMIN = "super_admin";
const ADMIN = "admin";
const AGENT = "agent";

export function isSuperAdmin(user) {
  return !!user && user.role === SUPER_ADMIN;
}

export function isAdmin(user) {
  return !!user && (user.role === SUPER_ADMIN || user.role === ADMIN);
}

export function requireAuth(user) {
  if (!user) {
    return Response.json({ error: "Unauthorized", code: "AUTH_REQUIRED" }, { status: 401 });
  }
  return null;
}

export function requireRole(user, roles) {
  const authErr = requireAuth(user);
  if (authErr) return authErr;
  if (!roles.includes(user.role)) {
    return Response.json(
      { error: "Forbidden — insufficient permissions", code: "FORBIDDEN" },
      { status: 403 }
    );
  }
  return null;
}

export function validateSecutelEmail(email) {
  if (!email || typeof email !== "string") return false;
  const lower = email.trim().toLowerCase();
  return lower.endsWith("@" + ALLOWED_DOMAIN);
}

export function userDisplayName(user) {
  if (!user) return "System";
  const first = user.data?.first_name || user.first_name;
  const last = user.data?.last_name || user.last_name;
  if (first && last) return `${first} ${last}`;
  return first || last || user.email || user.full_name || "Unknown";
}

// Permission catalog — single source of truth for the platform.
export const PERMISSIONS = [
  "view_dashboard",
  "upload_data",
  "view_data",
  "manage_data",
  "view_analytics",
  "create_reports",
  "export_reports",
  "manage_access",
  "manage_users",
  "manage_integrations",
  "view_audit_logs",
  "manage_settings"
];

// Default permission sets per role.
export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: PERMISSIONS,
  admin: [
    "view_dashboard", "upload_data", "view_data", "manage_data",
    "view_analytics", "create_reports", "export_reports", "manage_access"
  ],
  agent: ["view_dashboard", "view_data", "view_analytics", "create_reports", "export_reports"]
};

export function effectivePermissions(user) {
  if (!user) return [];
  if (user.role === SUPER_ADMIN) return PERMISSIONS;
  const perms = user.data?.permissions || user.permissions || [];
  return Array.isArray(perms) ? perms : [];
}

export function hasPermission(user, perm) {
  if (!user) return false;
  if (user.role === SUPER_ADMIN) return true;
  return effectivePermissions(user).includes(perm);
}

// Immutable audit record. Always runs as service role so it cannot be blocked
// by the actor's own RLS, and never throws into the calling flow.
export async function logAudit(base44, user, action, details = {}) {
  try {
    await db.asServiceRole.entities.AuditLog.create({
      actor_id: user?.id || null,
      actor_name: userDisplayName(user),
      actor_email: user?.email || null,
      actor_role: user?.role || null,
      action,
      target_type: details.target_type || null,
      target_id: details.target_id || null,
      target_label: details.target_label || null,
      description: details.description || action,
      result: details.result || "success",
      metadata: details.metadata || null,
      ip_address: details.ip_address || null,
      user_agent: details.user_agent || null
    });
  } catch (e) {
    // Audit failures must never break the primary operation.
    console.error("Audit log failed:", e.message);
  }
}