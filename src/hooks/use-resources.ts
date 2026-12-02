"use client";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "@/lib/api-client";
import type { EmailAccountRow, TemplateRow, WhatsappAccountRow } from "@/lib/types";

export const useEmailAccounts = () =>
  useQuery({ queryKey: ["email-accounts"], queryFn: () => api.get<{ items: EmailAccountRow[] }>("/api/email-accounts").then((r) => r.items) });

export const useWhatsappAccounts = () =>
  useQuery({ queryKey: ["whatsapp-accounts"], queryFn: () => api.get<{ items: WhatsappAccountRow[] }>("/api/whatsapp-accounts").then((r) => r.items) });

export const useTemplates = (channel?: "EMAIL" | "WHATSAPP", approvedOnly?: boolean) =>
  useQuery({
    queryKey: ["templates", channel, approvedOnly],
    queryFn: () => api.get<{ items: TemplateRow[] }>(`/api/templates${qs({ channel, approvedOnly })}`).then((r) => r.items),
  });
