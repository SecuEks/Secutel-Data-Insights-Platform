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
} as const

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS]
export type UserRole =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'SENIOR_SUPPORT'
  | 'SERVICE_DESK'
  | 'AGENT'

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: Object.values(PERMISSIONS),

  ADMIN: [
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

  SENIOR_SUPPORT: [
    PERMISSIONS.VIEW_AUDIT,
    PERMISSIONS.UPLOAD_DATA,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.EXPORT_REPORTS,
  ],

  SERVICE_DESK: [
    PERMISSIONS.UPLOAD_DATA,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
    PERMISSIONS.GENERATE_REPORTS,
    PERMISSIONS.EXPORT_REPORTS,
  ],

  AGENT: [
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.PREVIEW_REPORTS,
  ],
}

export function userHasPermission(
  role: string,
  overridesJson: string | null,
  permission: Permission,
): boolean {
  const normalizedRole = role.trim().toUpperCase() as UserRole
  if (normalizedRole === 'SUPER_ADMIN') return true

  if (overridesJson) {
    try {
      const overrides: unknown = JSON.parse(overridesJson)
      if (
        overrides !== null &&
        typeof overrides === 'object' &&
        !Array.isArray(overrides) &&
        typeof (overrides as Record<string, unknown>)[permission] === 'boolean'
      ) {
        return Boolean((overrides as Record<string, boolean>)[permission])
      }
    } catch { /* fall through */ }
  }

  const defaults = ROLE_PERMISSIONS[normalizedRole] || []
  return defaults.includes(permission)
}