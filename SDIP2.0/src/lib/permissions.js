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
  "manage_settings",
];

export const ROLE_LABELS = {
  super_admin: "Super Admin",
  admin: "Admin",
  agent: "Agent",
};

export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: PERMISSIONS,
  admin: [
    "view_dashboard",
    "upload_data",
    "view_data",
    "manage_data",
    "view_analytics",
    "create_reports",
    "export_reports",
    "manage_access",
    "manage_users",
    "view_audit_logs",
  ],
  agent: [
    "view_dashboard",
    "upload_data",
    "view_data",
    "view_analytics",
    "create_reports",
  ],
};

export const ROLE_BADGE_STYLES = {
  super_admin:
    "bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300",
  admin:
    "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  agent:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
};

export const STATUS_BADGE_STYLES = {
  active:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  invited:
    "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  suspended:
    "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300",
  removed:
    "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  pending:
    "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
  accepted:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  expired:
    "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
  revoked:
    "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  uploaded:
    "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
  validating:
    "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  processing:
    "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  processed:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  failed:
    "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  archived:
    "bg-slate-100 text-slate-500 dark:bg-slate-500/20 dark:text-slate-400",
  draft:
    "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
  connected:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  disconnected:
    "bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300",
  error:
    "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
  generated:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
};

function normalizeRole(role) {
  return String(role || "").trim().toLowerCase();
}

export function getPermissions(user) {
  if (!user) return [];

  const role = normalizeRole(user.role);

  if (role === "super_admin") {
    return PERMISSIONS;
  }

  const perms = user.data?.permissions || user.permissions || [];

  if (Array.isArray(perms) && perms.length > 0) {
    return perms;
  }

  return ROLE_DEFAULT_PERMISSIONS[role] || ROLE_DEFAULT_PERMISSIONS.agent;
}

export function hasPermission(user, perm) {
  if (!user) return false;

  const role = normalizeRole(user.role);

  if (role === "super_admin") {
    return true;
  }

  return getPermissions(user).includes(perm);
}

export function hasAnyPermission(user, perms) {
  if (!user) return false;

  const role = normalizeRole(user.role);

  if (role === "super_admin") {
    return true;
  }

  const owned = getPermissions(user);
  return perms.some((permission) => owned.includes(permission));
}

export function isSuperAdmin(user) {
  return normalizeRole(user?.role) === "super_admin";
}

export function isAdmin(user) {
  const role = normalizeRole(user?.role);
  return role === "super_admin" || role === "admin";
}

export function userDisplayName(user) {
  if (!user) return "";

  const first = user.data?.first_name || user.first_name;
  const last = user.data?.last_name || user.last_name;

  if (first && last) {
    return `${first} ${last}`;
  }

  return first || last || user.email || user.full_name || "";
}

export function userInitials(user) {
  const name = userDisplayName(user);

  if (!name) return "?";

  return name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
