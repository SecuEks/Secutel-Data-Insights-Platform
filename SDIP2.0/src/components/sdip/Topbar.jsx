import React from "react";
import { useNavigate } from "react-router-dom";
import {
  Moon,
  Sun,
  LogOut,
  Bell,
  ChevronDown,
  User,
  Lock,
  FileText,
  FileDown,
  UploadCloud,
  AlertCircle,
  UserPlus,
  Shield,
  Megaphone,
  Check,
  X,
} from "lucide-react";
import { useTheme } from "@/lib/themeContext";
import { useAuth } from "@/lib/AuthContext";
import {
  userDisplayName,
  userInitials,
  getRoleLabel,
  getRoleBadgeStyle,
} from "@/lib/permissions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import SecutelLogo from "./SecutelLogo";
import { relativeTime, useNotifications } from "@/hooks/useNotifications";

const EVENT_ICONS = {
  "report.generated": FileText,
  "report.export.ready": FileDown,
  "data.upload.succeeded": UploadCloud,
  "data.upload.failed": AlertCircle,
  "user.invited": UserPlus,
  "user.password_changed": Lock,
  "user.role_changed": Shield,
  "system.announcement": Megaphone,
};

export default function Topbar({ title, subtitle }) {
  const { theme, toggleTheme } = useTheme();
  const { user, logout, avatarUrl } = useAuth();
  const navigate = useNavigate();

  const {
    items: notifications,
    unread,
    loading: loadingNotifications,
    refresh: refreshNotifications,
    markRead,
    markAllRead,
    dismiss,
  } = useNotifications({ limit: 20 });

  const [bellOpen, setBellOpen] = React.useState(false);

  const handleLogout = () => {
    logout(false);
    window.location.href = "/login";
  };

  const goProfile = (tab) => {
    navigate(tab ? `/profile?tab=${tab}` : "/profile");
  };

  const onBellOpenChange = (open) => {
    setBellOpen(open);
    if (open) refreshNotifications();
  };

  const onNotificationClick = async (n) => {
    setBellOpen(false);
    if (!n.readAt) await markRead(n.id);
    if (n.link) navigate(n.link);
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md lg:px-6">
      <div className="flex h-9 shrink-0 items-center rounded-lg bg-card px-2.5 shadow-sm ring-1 ring-border dark:bg-white/95 dark:ring-0">
        <SecutelLogo className="h-6" />
      </div>

      <div className="min-w-0 flex-1">
        {title && (
          <h1 className="truncate text-base font-semibold text-foreground lg:text-lg">
            {title}
          </h1>
        )}
        {subtitle && (
          <p className="truncate text-xs text-muted-foreground lg:text-sm">
            {subtitle}
          </p>
        )}
      </div>

      <Button
        variant="ghost"
        size="icon"
        onClick={toggleTheme}
        aria-label="Toggle theme"
      >
        {theme === "light" ? (
          <Moon className="w-[18px] h-[18px]" />
        ) : (
          <Sun className="w-[18px] h-[18px]" />
        )}
      </Button>

      {/* ---------- Notifications bell ---------- */}
      <Popover open={bellOpen} onOpenChange={onBellOpenChange}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={`Notifications${
              unread > 0 ? ` (${unread} unread)` : ""
            }`}
          >
            <Bell className="w-[18px] h-[18px]" />
            {unread > 0 && (
              <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent align="end" sideOffset={8} className="w-96 p-0">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">
                Notifications
              </span>
              {unread > 0 && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  {unread} new
                </span>
              )}
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[420px] overflow-y-auto">
            {loadingNotifications && notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-muted-foreground">
                Loading…
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Bell className="mx-auto h-8 w-8 text-muted-foreground/40" />
                <p className="mt-2 text-xs text-muted-foreground">
                  You're all caught up.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {notifications.map((n) => {
                  const Icon = EVENT_ICONS[n.eventType] ?? Bell;
                  const isUnread = !n.readAt;
                  return (
                    <li key={n.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => onNotificationClick(n)}
                        className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40 ${
                          isUnread ? "bg-primary/[0.03]" : ""
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                            isUnread
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-sm ${
                                  isUnread
                                    ? "font-semibold text-foreground"
                                    : "font-medium text-foreground"
                                }`}
                              >
                                {n.title}
                              </div>
                              {n.body && (
                                <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                                  {n.body}
                                </div>
                              )}
                              <div className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                                {relativeTime(n.createdAt)}
                              </div>
                            </div>
                            {isUnread && (
                              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                            )}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          dismiss(n.id);
                        }}
                        className="absolute right-2 top-2 hidden h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground group-hover:flex"
                        aria-label="Dismiss"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-border px-4 py-2">
            <button
              type="button"
              onClick={() => {
                setBellOpen(false);
                goProfile("notifications");
              }}
              className="text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              Notification settings
            </button>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await markAllRead();
                  setBellOpen(false);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <Check className="h-3 w-3" />
                Mark all read
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* ---------- User avatar menu ---------- */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="flex items-center gap-1.5 rounded-full border border-transparent p-1 transition-colors hover:bg-accent"
            aria-label="Account menu"
          >
            <Avatar className="h-8 w-8">
              {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
              <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
                {userInitials(user)}
              </AvatarFallback>
            </Avatar>
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>
            <div className="flex flex-col">
              <span className="text-sm font-medium">
                {userDisplayName(user)}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {user?.email}
              </span>
              <span
                className={`mt-1.5 inline-flex w-fit rounded-full px-2 py-0.5 text-[10px] font-medium ${getRoleBadgeStyle(
                  user?.role,
                )}`}
              >
                {getRoleLabel(user?.role) || user?.role}
              </span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuItem onClick={() => goProfile()}>
            <User className="mr-2 h-4 w-4" />
            My Profile
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => goProfile("notifications")}>
            <Bell className="mr-2 h-4 w-4" />
            Notification Settings
          </DropdownMenuItem>

          <DropdownMenuItem onClick={() => goProfile("password")}>
            <Lock className="mr-2 h-4 w-4" />
            Change Password
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={handleLogout}
            className="text-destructive focus:text-destructive"
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}