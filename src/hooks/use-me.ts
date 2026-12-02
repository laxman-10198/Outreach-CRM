"use client";
import { useQuery } from "@tanstack/react-query";
import { ROLE_RANK, type Feature, type Role } from "@/lib/constants";
import { api } from "@/lib/api-client";
import type { Me } from "@/lib/types";

export function useMe() {
  const q = useQuery({ queryKey: ["me"], queryFn: () => api.get<{ user: Me }>("/api/auth/me").then((r) => r.user), staleTime: 60_000 });
  const me = q.data;
  const isSuperAdmin = me?.role === "SUPER_ADMIN";
  const can = (role: Role) => (me ? ROLE_RANK[me.role] >= ROLE_RANK[role] : false);
  /** Whether the Super Admin has enabled this feature for the current user. */
  const has = (feature: Feature) => (me ? isSuperAdmin || me.features.includes(feature) : false);
  return { me, isLoading: q.isLoading, can, has, isSuperAdmin };
}
