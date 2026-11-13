export type AuditLogInput = {
  userId?: string | null
  action: string
  entityType?: string | null
  entityId?: string | null
  details?: Record<string, unknown> | null
}

export type AuditLogEntry = {
  id: string
  userId: string | null
  userEmail: string | null
  userName: string | null
  action: string
  entityType: string | null
  entityId: string | null
  details: Record<string, unknown> | null
  createdAt: string
}

export type AuditLogFilters = {
  userId?: string
  action?: string
  entityType?: string
  from?: string
  to?: string
  limit?: number
}