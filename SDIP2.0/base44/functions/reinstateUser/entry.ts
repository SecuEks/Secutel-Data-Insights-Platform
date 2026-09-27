const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { requireRole, logAudit, userDisplayName } from '../../shared/sdip.ts';

// Reinstate a previously removed user. Restores status to active and marks the
// DeletedUser snapshot as reinstated. Super Admin only. Audit-logged.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const actor = await db.auth.me();
    const forbidden = requireRole(actor, ['super_admin']);
    if (forbidden) return forbidden;

    const body = await req.json();
    const { deleted_user_id } = body;
    if (!deleted_user_id) {
      return Response.json({ error: "deleted_user_id is required", code: "VALIDATION" }, { status: 400 });
    }

    const snapshots = await db.asServiceRole.entities.DeletedUser.filter({ id: deleted_user_id }, null, 1);
    const snapshot = snapshots && snapshots[0];
    if (!snapshot) {
      return Response.json({ error: "Deleted user record not found", code: "NOT_FOUND" }, { status: 404 });
    }

    // Restore the user's active status.
    await db.asServiceRole.entities.User.update(snapshot.user_id, {
      data: { status: 'active' }
    });

    // Mark the historical snapshot as reinstated (preserved, never destroyed).
    await db.asServiceRole.entities.DeletedUser.update(deleted_user_id, {
      data: {
        reinstated: true,
        reinstated_by_id: actor.id,
        reinstated_by_name: userDisplayName(actor),
        reinstated_date: new Date().toISOString()
      }
    });

    await logAudit(base44, actor, 'user.reinstated', {
      target_type: 'user',
      target_id: snapshot.user_id,
      target_label: snapshot.email,
      description: `Reinstated user ${snapshot.email}`,
      metadata: { previous_role: snapshot.previous_role }
    });

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message || "Internal error", code: "INTERNAL" }, { status: 500 });
  }
}