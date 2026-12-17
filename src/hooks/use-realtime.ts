"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

/**
 * Listens to /api/events (Server-Sent Events) and refreshes the affected queries. The browser reconnects on its own;
 * lists also poll slowly, so a dropped connection only delays updates.
 */
export function useRealtime(enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || typeof EventSource === "undefined") return;
    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      let e: { kind?: string; conversationId?: string | null };
      try {
        e = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (e.kind === "notification") {
        qc.invalidateQueries({ queryKey: ["notifications"] });
        return;
      }
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
      if (e.conversationId) qc.invalidateQueries({ queryKey: ["wa-conversation", e.conversationId] });
    };
    return () => es.close();
  }, [enabled, qc]);
}
