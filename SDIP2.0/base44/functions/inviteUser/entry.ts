const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import {
  requireRole, validateSecutelEmail, logAudit, userDisplayName,
  ROLE_DEFAULT_PERMISSIONS, isSuperAdmin
} from '../../shared/sdip.ts';

// Server-side user invitation. Enforces:
//  1. Only Super Admin may invite.
//  2. Email must belong to the approved @secutel.co.za domain.
//  3. Super Admin role cannot be assigned by anyone except an existing Super Admin.
//  4. Invitation record + audit event are created.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await db.auth.me();
    const forbidden = requireRole(user, ['super_admin']);
    if (forbidden) return forbidden;

    const body = await req.json();
    const { email, first_name, last_name, role, permissions, department } = body;

    if (!email || !role) {
      return Response.json({ error: "Email and role are required", code: "VALIDATION" }, { status: 400 });
    }
    if (!['super_admin', 'admin', 'agent'].includes(role)) {
      return Response.json({ error: "Invalid role", code: "VALIDATION" }, { status: 400 });
    }
    if (!validateSecutelEmail(email)) {
      return Response.json(
        { error: "Only @secutel.co.za corporate email addresses are allowed", code: "DOMAIN_NOT_ALLOWED" },
        { status: 400 }
      );
    }

    // Prevent privilege escalation: only a super admin may create another super admin.
    if (role === 'super_admin' && !isSuperAdmin(user)) {
      return Response.json({ error: "Cannot assign Super Admin role", code: "FORBIDDEN" }, { status: 403 });
    }

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const assignedPerms = permissions && permissions.length
      ? permissions
      : (ROLE_DEFAULT_PERMISSIONS[role] || []);

    // Create the platform user (sends the platform invitation email).
    let invited = false;
    try {
      await db.users.inviteUser(email.trim().toLowerCase(), role);
      invited = true;
    } catch (inviteErr) {
      // Surface a clean message; never expose internal stack traces.
      return Response.json(
        { error: inviteErr.message || "Invitation could not be sent", code: "INVITE_FAILED" },
        { status: 422 }
      );
    }

    // Record the invitation for auditability / User Management view.
    const invitation = await db.asServiceRole.entities.Invitation.create({
      email: email.trim().toLowerCase(),
      first_name: first_name || null,
      last_name: last_name || null,
      role,
      permissions: assignedPerms,
      department: department || null,
      status: 'pending',
      expires_at: expiresAt,
      invited_by_id: user.id,
      invited_by_name: userDisplayName(user)
    });

    await logAudit(base44, user, 'user.invited', {
      target_type: 'invitation',
      target_id: invitation.id,
      target_label: email,
      description: `Invited ${email} as ${role}`,
      metadata: { role, permissions: assignedPerms, department }
    });

    return Response.json({ ok: true, invitation });
  } catch (error) {
    return Response.json({ error: error.message || "Internal error", code: "INTERNAL" }, { status: 500 });
  }
}