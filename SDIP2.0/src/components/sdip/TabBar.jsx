import React from "react";
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Upload,
  Database,
  Plug,
  BarChart3,
  FileText,
  Users,
  UserCog,
  FolderLock,
  ScrollText,
  Settings,
} from "lucide-react";
import { hasPermission, isSuperAdmin, PERMISSIONS } from "@/lib/permissions";

// Two classes of tabs:
//   • No `perm` key → visible to every signed-in user
//   • With `perm`   → visible only when the user holds that permission
//   • `superOnly`   → hidden for everyone except SUPER_ADMIN
//
// Every `perm` value below references PERMISSIONS.* — no stray strings.
const TABS = [
  // ---- Always visible (signed-in users) ----
  {
    label: "Dashboard",
    to: "/",
    icon: LayoutDashboard,
    end: true,
  },
  {
    label: "Data Library",
    to: "/data-library",
    icon: Database,
  },
  {
    label: "Analytics",
    to: "/analytics",
    icon: BarChart3,
  },

  // ---- Permission-gated ----
  {
    label: "Reports",
    to: "/reports",
    icon: FileText,
    perm: PERMISSIONS.VIEW_REPORTS,
  },
  {
    label: "Upload Data",
    to: "/upload",
    icon: Upload,
    perm: PERMISSIONS.UPLOAD_DATA,
  },
  {
    label: "Data Sources",
    to: "/data-sources",
    icon: Plug,
    perm: PERMISSIONS.MANAGE_SETTINGS,
  },
  {
    label: "Users",
    to: "/users",
    icon: Users,
    perm: PERMISSIONS.MANAGE_USERS,
  },
  {
    label: "Access",
    to: "/access",
    icon: UserCog,
    perm: PERMISSIONS.MANAGE_USERS,
  },
  {
    label: "Deleted Users",
    to: "/deleted-users",
    icon: FolderLock,
    perm: PERMISSIONS.MANAGE_USERS,
    superOnly: true,
  },
  {
    label: "Audit Logs",
    to: "/audit",
    icon: ScrollText,
    perm: PERMISSIONS.VIEW_AUDIT,
  },
  {
    label: "Settings",
    to: "/settings",
    icon: Settings,
    perm: PERMISSIONS.MANAGE_SETTINGS,
  },
];

export default function TabBar({ user }) {
  const superAdmin = isSuperAdmin(user);

  const tabs = TABS.filter((tab) => {
    if (superAdmin) return true;
    if (tab.superOnly) return false;
    if (!tab.perm) return true;
    return hasPermission(user, tab.perm);
  });

  return (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-border bg-background px-4 lg:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((tab) => {
        const Icon = tab.icon;

        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {tab.label}
          </NavLink>
        );
      })}
    </div>
  );
}