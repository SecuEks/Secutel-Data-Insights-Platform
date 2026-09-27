const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { requireRole, logAudit, ROLE_DEFAULT_PERMISSIONS, PERMISSIONS } from '../../shared/sdip.ts';

// Change a user's role and/or permissions. Super Admin only for role changes;
// Super Admin can assign any role. Admins may only adjust Agent permissions
// (enforced server-side). Audit-logged.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const actor = await db.auth.me();
    const forbidden = requireRole(actor, ['super_admin', 'admin']);
    if (forbidden) return forbidden;

    const body = await req.json();
    const { user_id, role, permissions } = body;
    if (!user_id) {
      return Response.json({ error: "user_id is required", code: "VALIDATION" }, { status: 400 });
    }

    const users = await db.asServiceRole.entities.User.filter({ id: user_id }, null, 1);
    const target = users && users[0];
    if (!target) {
      return Response.json({ error: "User not found", code: "NOT_FOUND" }, { status: 404 });
    }

    // Admins cannot touch super admins or other admins — only agents.
    if (actor.role === 'admin' && target.role !== 'agent') {
      return Response.json({ error: "Admins may only manage Agent accounts", code: "FORBIDDEN" }, { status: 403 });
    }
    // Only super admin may change roles, and never to super_admin via this endpoint
    // (super admins are created through the invitation flow only).
    if (role && role !== target.role) {
      if (actor.role !== 'super_admin') {
        return Response.json({ error: "Only Super Admin may change roles", code: "FORBIDDEN" }, { status: 403 });
      }
      if (role === 'super_admin') {
        return Response.json({ error: "Use the invitation flow to create Super Admins", code: "FORBIDDEN" }, { status: 403 });
      }
      if (!['admin', 'agent'].includes(role)) {
        return Response.json({ error: "Invalid role", code: "VALIDATION" }, { status: 400 });
      }
    }

    const updateData = {};
    if (role && role !== target.role) {
      updateData.role = role;
      updateData.data = { ...(target.data || {}), permissions: ROLE_DEFAULT_PERMISSIONS[role] || [] };
    } else if (permissions !== undefined) {
      // Validate permissions against the catalog.
      const valid = permissions.filter((p) => PERMISSIONS.includes(p));
      updateData.data = { ...(target.data || {}), permissions: valid };
    }

    if (Object.keys(updateData).length === 0) {
      return Response.json({ ok: true, unchanged: true });
    }

    await db.asServiceRole.entities.User.update(user_id, updateData);

    await logAudit(base44, actor, 'user.role_changed', {
      target_type: 'user',
      target_id: target.id,
      target_label: target.email,
      description: `Updated ${target.email}: ${role ? `role → ${role}` : 'permissions updated'}`,
      metadata: { previous_role: target.role, new_role: role || target.role, permissions: updateData.data?.permissions }
    });

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message || "Internal error", code: "INTERNAL" }, { status: 500 });
  }
}