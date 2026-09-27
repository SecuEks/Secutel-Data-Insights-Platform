import React from "react";
import { useNavigate } from "react-router-dom";
import { Moon, Sun, LogOut, Bell, ChevronDown } from "lucide-react";
import { useTheme } from "@/lib/themeContext";
import { useAuth } from "@/lib/AuthContext";
import { userDisplayName, userInitials, ROLE_LABELS, ROLE_BADGE_STYLES } from "@/lib/permissions";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import SecutelLogo from "./SecutelLogo";

export default function Topbar({ title, subtitle }) {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout(false);
    window.location.href = "/login";
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md lg:px-6">
      <div className="flex h-9 shrink-0 items-center rounded-lg bg-card px-2.5 shadow-sm ring-1 ring-border dark:bg-white/95 dark:ring-0">
        <SecutelLogo className="h-6" />
      </div>
      <div className="min-w-0 flex-1">
        {title && <h1 className="truncate text-base font-semibold text-foreground lg:text-lg">{title}</h1>}
        {subtitle && <p className="truncate text-xs text-muted-foreground lg:text-sm">{subtitle}</p>}
      </div>

      <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
        {theme === "light" ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
      </Button>

      <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
        <Bell className="w-[18px] h-[18px]" />
        <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2 rounded-full border border-transparent pl-1 pr-2 py-1 transition-colors hover:bg-accent">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
                {userInitials(user)}
              </AvatarFallback>
            </Avatar>
            <div className="hidden text-left sm:block">
              <div className="text-xs font-medium leading-tight text-foreground">{userDisplayName(user)}</div>
              <div className="text-[10px] leading-tight text-muted-foreground">{ROLE_LABELS[user?.role] || user?.role}</div>
            </div>
            <ChevronDown className="hidden h-4 w-4 text-muted-foreground sm:block" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>
            <div className="flex flex-col">
              <span className="text-sm font-medium">{userDisplayName(user)}</span>
              <span className="text-xs font-normal text-muted-foreground">{user?.email}</span>
              <span className={`mt-1.5 inline-flex w-fit rounded-full px-2 py-0.5 text-[10px] font-medium ${ROLE_BADGE_STYLES[user?.role]}`}>
                {ROLE_LABELS[user?.role]}
              </span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}