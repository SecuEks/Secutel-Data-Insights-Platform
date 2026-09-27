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
import { hasPermission, isSuperAdmin } from "@/lib/permissions";

const TABS = [
  {
    label: "Dashboard",
    to: "/",
    icon: LayoutDashboard,
    perm: "view_dashboard",
    end: true,
  },
  {
    label: "Upload Data",
    to: "/upload",
    icon: Upload,
    perm: "upload_data",
  },
  {
    label: "Data Library",
    to: "/data-library",
    icon: Database,
    perm: "view_data",
  },
  {
    label: "Data Sources",
    to: "/data-sources",
    icon: Plug,
    perm: "manage_integrations",
  },
  {
    label: "Analytics",
    to: "/analytics",
    icon: BarChart3,
    perm: "view_analytics",
  },
  {
    label: "Reports",
    to: "/reports",
    icon: FileText,
    perm: "create_reports",
  },
  {
    label: "Users",
    to: "/users",
    icon: Users,
    perm: "manage_users",
  },
  {
    label: "Access",
    to: "/access",
    icon: UserCog,
    perm: "manage_access",
  },
  {
    label: "Deleted Users",
    to: "/deleted-users",
    icon: FolderLock,
    perm: "manage_users",
    superOnly: true,
  },
  {
    label: "Audit Logs",
    to: "/audit",
    icon: ScrollText,
    perm: "view_audit_logs",
  },
  {
    label: "Settings",
    to: "/settings",
    icon: Settings,
    perm: "manage_settings",
  },
];

export default function TabBar({ user }) {
  const superAdmin = isSuperAdmin(user);

  const tabs = TABS.filter((tab) => {
    // Super Admin has full visibility across the SDIP system.
    if (superAdmin) return true;

    // Deleted Users is restricted to Super Admin.
    if (tab.superOnly) return false;

    // Admin/Agent navigation remains permission-controlled.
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
