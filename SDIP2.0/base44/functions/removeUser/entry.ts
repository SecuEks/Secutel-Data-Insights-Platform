const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { requireRole, logAudit, userDisplayName } from '../../shared/sdip.ts';

// Soft-delete a user: snapshot to DeletedUser, mark the User record as removed,
// never destroy the identity. Super Admin only. Audit-logged.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const actor = await db.auth.me();
    const forbidden = requireRole(actor, ['super_admin']);
    if (forbidden) return forbidden;

    const body = await req.json();
    const { user_id, reason } = body;
    if (!user_id) {
      return Response.json({ error: "user_id is required", code: "VALIDATION" }, { status: 400 });
    }
    if (user_id === actor.id) {
      return Response.json({ error: "You cannot remove your own account", code: "SELF_ACTION" }, { status: 400 });
    }

    // Fetch the target user (service role so admins can read any user).
    const users = await db.asServiceRole.entities.User.filter({ id: user_id }, null, 1);
    const target = users && users[0];
    if (!target) {
      return Response.json({ error: "User not found", code: "NOT_FOUND" }, { status: 404 });
    }

    // Preserve the historical snapshot.
    await db.asServiceRole.entities.DeletedUser.create({
      user_id: target.id,
      email: target.email,
      first_name: target.data?.first_name || null,
      last_name: target.data?.last_name || null,
      previous_role: target.role,
      previous_status: target.data?.status || 'active',
      previous_permissions: target.data?.permissions || [],
      department: target.data?.department || null,
      region: target.data?.region || null,
      deleted_by_id: actor.id,
      deleted_by_name: userDisplayName(actor),
      deletion_date: new Date().toISOString(),
      deletion_reason: reason || "Removed by administrator"
    });

    // Soft-delete: mark removed rather than destroying the record.
    await db.asServiceRole.entities.User.update(user_id, {
      data: { status: 'removed' }
    });

    await logAudit(base44, actor, 'user.removed', {
      target_type: 'user',
      target_id: target.id,
      target_label: target.email,
      description: `Removed user ${target.email}`,
      metadata: { reason: reason || "Removed by administrator", previous_role: target.role }
    });

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message || "Internal error", code: "INTERNAL" }, { status: 500 });
  }
}