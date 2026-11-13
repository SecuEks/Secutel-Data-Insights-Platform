// @ts-nocheck
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/api/apiClient";

const POLL_INTERVAL_MS = 30_000;

/**
 * Fetches the current user's notifications and exposes mutation helpers.
 *
 * - `items`   — latest N notifications (newest first)
 * - `unread`  — unread count (drives the bell dot)
 * - `refresh` — re-fetch; called on mount, on dropdown open, and every 30s
 *
 * Mutations (markRead / markAllRead / dismiss) apply optimistically and
 * revert via a silent refresh if the server rejects.
 */
export function useNotifications({ limit = 20, poll = true } = {}) {
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest(
        `/api/notifications?limit=${limit}`,
      );
      if (!mountedRef.current) return;
      const data = res?.data ?? {};
      setItems(Array.isArray(data.notifications) ? data.notifications : []);
      setUnread(typeof data.unread === "number" ? data.unread : 0);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    mountedRef.current = true;
    refresh();

    if (!poll) {
      return () => {
        mountedRef.current = false;
      };
    }

    const id = setInterval(refresh, POLL_INTERVAL_MS);
    return () => {
      mountedRef.current = false;
      clearInterval(id);
    };
  }, [refresh, poll]);

  const markRead = useCallback(
    async (id) => {
      // Optimistic
      setItems((prev) =>
        prev.map((n) =>
          n.id === id && !n.readAt
            ? { ...n, readAt: new Date().toISOString() }
            : n,
        ),
      );
      setUnread((prev) => {
        const target = items.find((n) => n.id === id);
        return target && !target.readAt ? Math.max(0, prev - 1) : prev;
      });

      try {
        await apiRequest(`/api/notifications/${id}/read`, {
          method: "POST",
        });
      } catch {
        refresh();
      }
    },
    [items, refresh],
  );

  const markAllRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setItems((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso })),
    );
    setUnread(0);

    try {
      await apiRequest("/api/notifications/mark-all-read", {
        method: "POST",
      });
    } catch {
      refresh();
    }
  }, [refresh]);

  const dismiss = useCallback(
    async (id) => {
      const target = items.find((n) => n.id === id);
      setItems((prev) => prev.filter((n) => n.id !== id));
      if (target && !target.readAt) {
        setUnread((prev) => Math.max(0, prev - 1));
      }

      try {
        await apiRequest(`/api/notifications/${id}`, {
          method: "DELETE",
        });
      } catch {
        refresh();
      }
    },
    [items, refresh],
  );

  return {
    items,
    unread,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
    dismiss,
  };
}

/**
 * Human-friendly relative time.
 *   < 30s   → "just now"
 *   < 60s   → "42s ago"
 *   < 60m   → "12m ago"
 *   < 24h   → "3h ago"
 *   yesterday → "yesterday"
 *   < 7d    → "4d ago"
 *   else    → "12 Oct"
 */
export function relativeTime(iso) {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";

  const diffMs = Math.max(0, Date.now() - then);
  const s = Math.floor(diffMs / 1000);
  if (s < 30) return "just now";
  if (s < 60) return `${s}s ago`;

  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;

  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;

  const d = Math.floor(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d}d ago`;

  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
}