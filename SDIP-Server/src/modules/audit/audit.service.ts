import { auditRepository } from './audit.repository.js'

import type {
  AuditLogEntry,
  AuditLogFilters,
  AuditLogInput,
} from './audit.types.js'

export class AuditService {
  async record(input: AuditLogInput): Promise<void> {
    try {
      await auditRepository.record(input)
    } catch (error) {
      // Audit logging must never break the calling request.
      console.error('[audit] failed to record event:', error)
    }
  }

  async list(filters: AuditLogFilters): Promise<AuditLogEntry[]> {
    return auditRepository.list(filters)
  }

  async distinctActions(): Promise<string[]> {
    return auditRepository.distinctActions()
  }
}

export const auditService = new AuditService()

/**
 * Fire-and-forget audit log. Never throws — any failure is swallowed.
 * Call this from any route handler where you want an event recorded.
 */
export function recordAudit(input: AuditLogInput): Promise<void> {
  return auditService.record(input)
}