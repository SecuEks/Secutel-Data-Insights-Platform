// @ts-nocheck

// ---------------------------------------------------------------------------
// Permission constants — every string the app can check lives here.
// ---------------------------------------------------------------------------
export const PERMISSIONS = {
  MANAGE_USERS: 'manage_users',
  MANAGE_SETTINGS: 'manage_settings',
  VIEW_AUDIT: 'view_audit',
  UPLOAD_DATA: 'upload_data',
  DELETE_DATA: 'delete_data',
  VIEW_REPORTS: 'view_reports',
  PREVIEW_REPORTS: 'preview_reports',
  GENERATE_REPORTS: 'generate_reports',
  EXPORT_REPORTS: 'export_reports',
};

export const PERMISSION_LABELS = {
  manage_users: 'Manage Users & Roles',
  manage_settings: 'Manage System Settings',
  view_audit: 'View Audit Logs',
  upload_data: 'Upload Data',
  delete_data: 'Delete Data Files',
  view_reports: 'View Reports Page',
  preview_reports: 'Preview Reports',
  generate_reports: 'Generate & Save Reports',
  export_reports: 'Export Reports (PDF/Excel/CSV)',
};

// ---------------------------------------------------------------------------
// Role → default permissions. Keys are lowercase; DB values are uppercase
// and are normalized before lookup.
// ---------------------------------------------------------------------------
export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: Object.values(PERMISSIONS),

  admin: [
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.MANAGE_SETTINGS,
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.UPLOAD_DATA,
    PERMISSIONS.DELETE_DATA,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.EXPORT_REPORTS,
  ],

  senior_support: [
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.UPLOAD_DATA,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.EXPORT_REPORTS,
  ],

  service_desk: [
    PERMISSIONS.UPLOAD_DATA,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.EXPORT_REPORTS,
  ],

  agent: [
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
  ],
};

// ---------------------------------------------------------------------------
// Role metadata — labels + badge styles. Keys are lowercase.
// ---------------------------------------------------------------------------
export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  senior_support: 'Senior Support',
  service_desk: 'Service Desk',
  agent: 'Agent',
};

export const ROLE_BADGE_STYLES = {
  super_admin: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  admin: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  senior_support: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
  service_desk: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  agent: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300',
};

export const STATUS_BADGE_STYLES = {
  active: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  invited: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  suspended: 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300',
  removed: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  pending: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  accepted: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  expired: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300',
  revoked: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  uploaded: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300',
  validating: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  processing: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
  processed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  failed: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  archived: 'bg-slate-100 text-slate-500 dark:bg-slate-500/20 dark:text-slate-400',
  draft: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300',
  connected: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
  disconnected: 'bg-slate-100 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300',
  error: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  generated: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
};

// ---------------------------------------------------------------------------
// Role / badge lookup (case-insensitive)
// ---------------------------------------------------------------------------
function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

export function getRoleLabel(role) {
  return ROLE_LABELS[normalizeRole(role)] || role || '';
}

export function getRoleBadgeStyle(role) {
  return ROLE_BADGE_STYLES[normalizeRole(role)] || '';
}

// ---------------------------------------------------------------------------
// Permission resolution
// Server-resolved permissions are authoritative; local role defaults are only
// used before the authenticated profile has been loaded.
// ---------------------------------------------------------------------------
export function getPermissions(user) {
  if (!user) return [];

  const role = normalizeRole(user.role);
  const roleDefaults = ROLE_DEFAULT_PERMISSIONS[role] || [];

  if (role === 'super_admin') {
    return Object.values(PERMISSIONS);
  }

  let effectivePermissions = user.permissions ?? user.data?.permissions;
  if (typeof effectivePermissions === "string") {
    try {
      effectivePermissions = JSON.parse(effectivePermissions);
    } catch {
      effectivePermissions = null;
    }
  }
  if (Array.isArray(effectivePermissions)) {
    return effectivePermissions.filter((permission) =>
      Object.values(PERMISSIONS).includes(permission),
    );
  }

  const rawOverrides =
    user.permissions_override ??
    user.permissionOverrides ??
    user.data?.permissions_override ??
    user.data?.permissionOverrides;
  let overrides = rawOverrides;
  if (typeof rawOverrides === 'string') {
    try {
      overrides = JSON.parse(rawOverrides);
    } catch {
      overrides = {};
    }
  }

  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return roleDefaults;
  }

  const permissions = new Set(roleDefaults);
  for (const [permission, allowed] of Object.entries(overrides)) {
    if (!Object.values(PERMISSIONS).includes(permission)) continue;
    if (allowed) permissions.add(permission);
    else permissions.delete(permission);
  }
  return Array.from(permissions);
}

export function hasPermission(user, permission) {
  if (!user) return false;
  const role = normalizeRole(user.role);
  if (role === 'super_admin') return true;
  return getPermissions(user).includes(permission);
}

export function hasAnyPermission(user, permissions) {
  if (!user) return false;
  const role = normalizeRole(user.role);
  if (role === 'super_admin') return true;
  const owned = getPermissions(user);
  return permissions.some((p) => owned.includes(p));
}

export function hasAllPermissions(user, permissions) {
  if (!user) return false;
  const role = normalizeRole(user.role);
  if (role === 'super_admin') return true;
  const owned = getPermissions(user);
  return permissions.every((p) => owned.includes(p));
}

export function isSuperAdmin(user) {
  return normalizeRole(user?.role) === 'super_admin';
}

export function isAdmin(user) {
  const role = normalizeRole(user?.role);
  return role === 'super_admin' || role === 'admin';
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------
export function userDisplayName(user) {
  if (!user) return '';
  const first = user.data?.first_name || user.first_name;
  const last = user.data?.last_name || user.last_name;
  if (first && last) return `${first} ${last}`;
  return first || last || user.email || user.full_name || user.name || '';
}

export function userInitials(user) {
  const name = userDisplayName(user);
  if (!name) return '?';
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}