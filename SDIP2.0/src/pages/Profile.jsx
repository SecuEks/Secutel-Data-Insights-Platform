// @ts-nocheck
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Loader2, Camera, Trash2, Save, Lock, Bell, User as UserIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/use-toast";
import { useAuth } from "@/lib/AuthContext";
import { apiRequest } from "@/api/apiClient";
import {
  userDisplayName,
  userInitials,
  ROLE_LABELS,
  ROLE_BADGE_STYLES,
} from "@/lib/permissions";

// ---------------------------------------------------------------------------
// Preset avatars — inline SVG, rendered to PNG client-side and uploaded
// through the same endpoint as a normal file upload. No backend changes.
// ---------------------------------------------------------------------------
const AVATAR_PRESETS = [
  {
    id: "aurora",
    label: "Aurora",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
      <defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6366f1"/>
        <stop offset="50%" stop-color="#a855f7"/>
        <stop offset="100%" stop-color="#ec4899"/>
      </linearGradient></defs>
      <rect width="256" height="256" fill="url(#a)"/>
    </svg>`,
  },
  {
    id: "ocean",
    label: "Ocean",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
      <defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0ea5e9"/>
        <stop offset="100%" stop-color="#14b8a6"/>
      </linearGradient></defs>
      <rect width="256" height="256" fill="url(#b)"/>
    </svg>`,
  },
  {
    id: "sunset",
    label: "Sunset",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
      <defs><linearGradient id="c" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f97316"/>
        <stop offset="100%" stop-color="#ec4899"/>
      </linearGradient></defs>
      <rect width="256" height="256" fill="url(#c)"/>
    </svg>`,
  },
  {
    id: "forest",
    label: "Forest",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
      <rect width="256" height="256" fill="#16a34a"/>
      <polygon points="128,60 200,196 56,196" fill="#86efac"/>
    </svg>`,
  },
  {
    id: "sun",
    label: "Sun",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
      <rect width="256" height="256" fill="#f59e0b"/>
      <circle cx="128" cy="128" r="60" fill="#fef3c7"/>
      <circle cx="128" cy="128" r="32" fill="#fb923c"/>
    </svg>`,
  },
  {
    id: "night",
    label: "Night",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
      <rect width="256" height="256" fill="#1e293b"/>
      <circle cx="118" cy="128" r="70" fill="#e2e8f0"/>
      <circle cx="148" cy="115" r="62" fill="#1e293b"/>
    </svg>`,
  },
];

/** Render an inline SVG string to a PNG blob via an offscreen canvas. */
async function svgToPngBlob(svgString, size = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const svgBlob = new Blob([svgString], { type: "image/svg+xml" });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, size, size);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (blob) resolve(blob);
          else reject(new Error("Canvas toBlob failed"));
        },
        "image/png",
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not render preset"));
    };
    img.src = url;
  });
}

// ---------------------------------------------------------------------------
// Account tab
// ---------------------------------------------------------------------------
function AccountTab({ profile, onSaved }) {
  const { toast } = useToast();
  const { user, checkUserAuth, avatarUrl, refreshAvatar } = useAuth();
  const fileInputRef = useRef(null);

  const [firstName, setFirstName] = useState(profile?.firstName ?? "");
  const [lastName, setLastName] = useState(profile?.lastName ?? "");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState(null);

  useEffect(() => {
    setFirstName(profile?.firstName ?? "");
    setLastName(profile?.lastName ?? "");
  }, [profile?.firstName, profile?.lastName]);

  const dirty =
    firstName !== (profile?.firstName ?? "") ||
    lastName !== (profile?.lastName ?? "");

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest("/api/users/me", {
        method: "PATCH",
        body: JSON.stringify({ firstName, lastName }),
      });
      await checkUserAuth();
      onSaved?.();
      toast({ title: "Profile updated" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not save",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  const uploadBlob = async (blob, filename) => {
    const fd = new FormData();
    fd.append("file", blob, filename);
    await apiRequest("/api/users/me/avatar", { method: "POST", body: fd });
    await refreshAvatar();
    onSaved?.();
  };

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingAvatar(true);
    try {
      await uploadBlob(file, file.name);
      toast({ title: "Avatar updated" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Upload failed",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handlePresetClick = async (preset) => {
    setApplyingPreset(preset.id);
    try {
      const blob = await svgToPngBlob(preset.svg);
      await uploadBlob(blob, `${preset.id}.png`);
      toast({ title: `Avatar set: ${preset.label}` });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not apply preset",
        description: err?.message || "Please try again.",
      });
    } finally {
      setApplyingPreset(null);
    }
  };

  const handleAvatarRemove = async () => {
    if (!confirm("Remove your profile picture?")) return;
    setRemovingAvatar(true);
    try {
      await apiRequest("/api/users/me/avatar", { method: "DELETE" });
      await refreshAvatar();
      onSaved?.();
      toast({ title: "Avatar removed" });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not remove",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setRemovingAvatar(false);
    }
  };

  const busy = uploadingAvatar || removingAvatar || Boolean(applyingPreset);

  return (
    <div className="space-y-6">
      {/* Avatar + presets */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <Avatar className="h-20 w-20 shrink-0">
          {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
          <AvatarFallback className="bg-primary text-2xl text-primary-foreground">
            {userInitials(user)}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1 space-y-3">
          {/* Preset row */}
          <div>
            <p className="text-xs font-medium text-foreground">
              Pick a preset
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {AVATAR_PRESETS.map((preset) => {
                const active = applyingPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Set avatar to ${preset.label}`}
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => handlePresetClick(preset)}
                    className="relative h-10 w-10 overflow-hidden rounded-full ring-1 ring-border transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                    style={{
                      backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(
                        preset.svg,
                      )}")`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  >
                    {active ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                        <Loader2 className="h-4 w-4 animate-spin text-white" />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <Separator />

          {/* Upload / remove */}
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleAvatarChange}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingAvatar ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Camera className="mr-2 h-4 w-4" />
              )}
              Upload picture
            </Button>

            {avatarUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={handleAvatarRemove}
              >
                {removingAvatar ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="mr-2 h-4 w-4" />
                )}
                Remove
              </Button>
            ) : null}
          </div>

          <p className="text-xs text-muted-foreground">
            PNG, JPEG, or WebP · up to 5 MB · resized to 256×256
          </p>
        </div>
      </div>

      <Separator />

      {/* Name row */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="firstName">First name</Label>
          <Input
            id="firstName"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            maxLength={80}
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="lastName">Last name</Label>
          <Input
            id="lastName"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            maxLength={80}
            className="mt-1.5"
          />
        </div>
      </div>

      {/* Read-only row */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Email</Label>
          <Input value={profile?.email ?? ""} readOnly className="mt-1.5 bg-muted" />
        </div>
        <div>
          <Label>Role</Label>
          <div className="mt-1.5 flex h-10 items-center">
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                ROLE_BADGE_STYLES[profile?.role] ?? ""
              }`}
            >
              {ROLE_LABELS[profile?.role] || profile?.role}
            </span>
          </div>
        </div>
      </div>

      <Separator />

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={!dirty || saving}>
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Save className="mr-2 h-4 w-4" />
          )}
          Save changes
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Password tab
// ---------------------------------------------------------------------------
function PasswordTab() {
  const { toast } = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== confirm) {
      toast({
        variant: "destructive",
        title: "Passwords do not match",
        description: "The new password and confirmation must match.",
      });
      return;
    }
    if (next.length < 8) {
      toast({
        variant: "destructive",
        title: "Password too short",
        description: "Use at least 8 characters.",
      });
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/api/users/me/password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: current,
          newPassword: next,
        }),
      });
      setCurrent("");
      setNext("");
      setConfirm("");
      toast({
        title: "Password changed",
        description: "Use your new password next time you sign in.",
      });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not change password",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-md space-y-4">
      <div>
        <Label htmlFor="current">Current password</Label>
        <Input
          id="current"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          required
          className="mt-1.5"
        />
      </div>
      <div>
        <Label htmlFor="next">New password</Label>
        <Input
          id="next"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
          minLength={8}
          maxLength={128}
          className="mt-1.5"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          8–128 characters. Use a mix of letters, numbers, and symbols.
        </p>
      </div>
      <div>
        <Label htmlFor="confirm">Confirm new password</Label>
        <Input
          id="confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          className="mt-1.5"
        />
      </div>
      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={busy || !current || !next || !confirm}>
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Lock className="mr-2 h-4 w-4" />
          )}
          Change password
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Notifications tab
// ---------------------------------------------------------------------------
function NotificationsTab() {
  const { toast } = useToast();
  const [prefs, setPrefs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [remindersLoading, setRemindersLoading] = useState(true);
  const [reminderSubmitting, setReminderSubmitting] = useState(false);
  const [reminderTitle, setReminderTitle] = useState("");
  const [reminderNotes, setReminderNotes] = useState("");
  const [repeatType, setRepeatType] = useState("ONCE");
  const [dueDate, setDueDate] = useState("");
  const [weekday, setWeekday] = useState("1");
  const [dueTime, setDueTime] = useState("09:00");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest("/api/notifications/preferences");
      setPrefs(res?.data?.preferences ?? []);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not load preferences",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadReminders = useCallback(async () => {
    setRemindersLoading(true);
    try {
      const res = await apiRequest("/api/notifications/reminders");
      setReminders(res?.data ?? []);
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not load reminders",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setRemindersLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    loadReminders();
  }, [load, loadReminders]);

  const createPersonalReminder = async (event) => {
    event.preventDefault();
    setReminderSubmitting(true);
    try {
      await apiRequest("/api/notifications/reminders", {
        method: "POST",
        body: JSON.stringify({
          title: reminderTitle,
          notes: reminderNotes,
          repeatType,
          dueDate: repeatType === "ONCE" ? dueDate : undefined,
          weekday: repeatType === "WEEKLY" ? Number(weekday) : undefined,
          dueTime,
        }),
      });
      setReminderTitle("");
      setReminderNotes("");
      setDueDate("");
      await loadReminders();
      toast({ title: "Reminder scheduled", description: "It will appear in your notification bell at the selected time." });
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not schedule reminder",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setReminderSubmitting(false);
    }
  };

  const toggleReminder = async (reminder, enabled) => {
    setReminders((current) =>
      current.map((item) => item.id === reminder.id ? { ...item, enabled: enabled ? 1 : 0 } : item),
    );
    try {
      await apiRequest(`/api/notifications/reminders/${reminder.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      });
    } catch (err) {
      setReminders((current) =>
        current.map((item) => item.id === reminder.id ? { ...item, enabled: reminder.enabled } : item),
      );
      toast({
        variant: "destructive",
        title: "Could not update reminder",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    }
  };

  const removeReminder = async (reminder) => {
    try {
      await apiRequest(`/api/notifications/reminders/${reminder.id}`, { method: "DELETE" });
      setReminders((current) => current.filter((item) => item.id !== reminder.id));
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Could not delete reminder",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    }
  };

  const toggle = async (eventType, enabled) => {
    setSavingId(eventType);
    setPrefs((prev) =>
      prev.map((p) => (p.eventType === eventType ? { ...p, enabled } : p)),
    );
    try {
      const res = await apiRequest("/api/notifications/preferences", {
        method: "PATCH",
        body: JSON.stringify({ preferences: [{ eventType, enabled }] }),
      });
      setPrefs(res?.data?.preferences ?? []);
    } catch (err) {
      setPrefs((prev) =>
        prev.map((p) =>
          p.eventType === eventType ? { ...p, enabled: !enabled } : p,
        ),
      );
      toast({
        variant: "destructive",
        title: "Could not save preference",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    } finally {
      setSavingId(null);
    }
  };

  const LABELS = {
    "report.generated": { label: "Report generated", description: "When a report you requested is ready to view" },
    "report.export.ready": { label: "Report export ready", description: "When a PDF / Excel / CSV export has finished" },
    "data.upload.succeeded": { label: "Data upload succeeded", description: "When a workbook you uploaded has been processed" },
    "data.upload.failed": { label: "Data upload failed", description: "When an upload could not be processed" },
    "user.invited": { label: "User invited", description: "When someone invites you to the platform" },
    "user.password_changed": { label: "Password changed", description: "Security notice when your password changes" },
    "user.role_changed": { label: "Role changed", description: "When your access level is updated" },
    "system.announcement": { label: "System announcements", description: "Important notices from administrators" },
    "reminder.due": { label: "Personal reminders", description: "When one of your reminders is due" },
    "report.weekly.assignment": { label: "Weekly report assignments", description: "When a Monday report is generated for you" },
    "report.weekly.failed": { label: "Weekly report schedule issues", description: "When a Monday report cannot be generated" },
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading preferences…
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-1">
      <h3 className="mb-2 text-base font-semibold text-foreground">Notification preferences</h3>
      <p className="mb-4 text-sm text-muted-foreground">
        Choose which events show up in your notification bell. Changes save
        immediately.
      </p>
      {(prefs ?? []).map((p) => {
        const meta = LABELS[p.eventType] ?? { label: p.eventType, description: "" };
        return (
          <div
            key={p.eventType}
            className="flex items-center justify-between gap-6 border-b border-border py-3 last:border-b-0"
          >
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">{meta.label}</div>
              {meta.description ? (
                <div className="text-xs text-muted-foreground">{meta.description}</div>
              ) : null}
            </div>
            <Switch
              checked={p.enabled}
              disabled={savingId === p.eventType}
              onCheckedChange={(checked) => toggle(p.eventType, checked)}
            />
          </div>
        );
      })}
      {!prefs?.length && <p className="py-3 text-sm text-muted-foreground">No notification preferences found.</p>}
      </section>

      <section className="space-y-4 border-t border-border pt-6">
        <div>
          <h3 className="text-base font-semibold text-foreground">Personal reminders</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Set a one-time or weekly in-app reminder. Times use Africa/Johannesburg.
            Reminders appear in the notification bell; they do not play an alarm sound.
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm">
          <p className="font-medium text-foreground">Monday Service Desk reports</p>
          <p className="mt-1 text-muted-foreground">
            At 09:00 Africa/Johannesburg every Monday, the system attempts Inactive Cameras,
            VV Maintenance, and Configuration Errors reports using the latest processed files.
            Report assignments rotate among active Service Desk users each week. Configuration
            Errors requires two processed files; the assigned user is notified if a report is skipped.
          </p>
        </div>

        <form onSubmit={createPersonalReminder} className="space-y-3 rounded-lg border border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reminder-title">Reminder</Label>
              <Input id="reminder-title" value={reminderTitle} onChange={(event) => setReminderTitle(event.target.value)} maxLength={120} required placeholder="e.g. Follow up with the service desk" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reminder-notes">Details (optional)</Label>
              <Input id="reminder-notes" value={reminderNotes} onChange={(event) => setReminderNotes(event.target.value)} maxLength={500} placeholder="What should you remember?" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reminder-repeat">Repeat</Label>
              <select id="reminder-repeat" value={repeatType} onChange={(event) => setRepeatType(event.target.value)} className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                <option value="ONCE">One time</option>
                <option value="WEEKLY">Every week</option>
              </select>
            </div>
            {repeatType === "ONCE" ? (
              <div className="space-y-1.5">
                <Label htmlFor="reminder-date">Date</Label>
                <Input id="reminder-date" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} required />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="reminder-weekday">Day</Label>
                <select id="reminder-weekday" value={weekday} onChange={(event) => setWeekday(event.target.value)} className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, index) => <option key={day} value={index}>{day}</option>)}
                </select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="reminder-time">Time</Label>
              <Input id="reminder-time" type="time" value={dueTime} onChange={(event) => setDueTime(event.target.value)} required />
            </div>
          </div>
          <Button type="submit" disabled={reminderSubmitting}>
            {reminderSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Schedule reminder
          </Button>
        </form>

        {remindersLoading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading reminders…</div>
        ) : reminders.length === 0 ? (
          <p className="py-3 text-sm text-muted-foreground">You have no scheduled reminders.</p>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {reminders.map((reminder) => {
              const when = reminder.repeat_type === "WEEKLY"
                ? `Every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][reminder.weekday]} at ${reminder.due_time}`
                : `${reminder.due_date} at ${reminder.due_time}`;
              return (
                <div key={reminder.id} className="flex items-center justify-between gap-4 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{reminder.title}</p>
                    <p className="text-xs text-muted-foreground">{when}{reminder.completed_at ? " · completed" : ""}</p>
                    {reminder.notes && <p className="mt-1 text-xs text-muted-foreground">{reminder.notes}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Switch checked={Boolean(reminder.enabled)} disabled={Boolean(reminder.completed_at)} onCheckedChange={(enabled) => toggleReminder(reminder, enabled)} aria-label={`Enable ${reminder.title}`} />
                    <Button type="button" variant="ghost" size="icon" onClick={() => removeReminder(reminder)} aria-label={`Delete ${reminder.title}`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Profile page
// ---------------------------------------------------------------------------
export default function Profile() {
  const { user, avatarUrl } = useAuth();
  const [params, setParams] = useSearchParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const tab = params.get("tab") || "account";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest("/api/users/me");
      setProfile(res?.data ?? null);
    } catch (err) {
      setError(err?.data?.error || err?.message || "Could not load profile");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onTabChange = (next) => {
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading profile…
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        {error || "Could not load profile"}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-3">
          <Avatar className="h-14 w-14">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
            <AvatarFallback className="bg-primary text-primary-foreground text-lg font-medium">
              {userInitials(user)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold text-foreground">
              {userDisplayName(user) || profile.email}
            </h1>
            <p className="text-sm text-muted-foreground">{profile.email}</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList>
          <TabsTrigger value="account">
            <UserIcon className="mr-1.5 h-4 w-4" />
            Account
          </TabsTrigger>
          <TabsTrigger value="password">
            <Lock className="mr-1.5 h-4 w-4" />
            Password
          </TabsTrigger>
          <TabsTrigger value="notifications">
            <Bell className="mr-1.5 h-4 w-4" />
            Notifications
          </TabsTrigger>
        </TabsList>

        <TabsContent value="account" className="mt-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <AccountTab profile={profile} onSaved={load} />
          </div>
        </TabsContent>

        <TabsContent value="password" className="mt-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <PasswordTab />
          </div>
        </TabsContent>

        <TabsContent value="notifications" className="mt-6">
          <div className="rounded-xl border border-border bg-card p-6">
            <NotificationsTab />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}