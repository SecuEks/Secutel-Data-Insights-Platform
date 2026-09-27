import React from "react";
import { Outlet } from "react-router-dom";
import TabBar from "./TabBar";
import Topbar from "./Topbar";
import { useAuth } from "@/lib/AuthContext";

// Application shell for all authenticated pages: top bar (identity, theme),
// tab navigation (role-aware, permission-filtered), and the page content.
export default function SdipLayout() {
  const { user } = useAuth();

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <Topbar />
      <TabBar user={user} />
      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}