import { getCachedToken, refreshIdToken } from "./firebase.ts";

export type StaffRole = "admin" | "supervisor" | "cashier" | "agent";

export interface StaffUser {
  id: number;
  email: string;
  fullName: string;
  username: string;
  role: StaffRole;
  phone: string | null;
  isActive: boolean;
  memberId: number | null;
  linkedAccount?: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SystemSetting {
  id: number;
  key: string;
  value: string;
  description: string;
  updatedBy: number | null;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: number;
  actorUserId: number | null;
  actorEmail: string | null;
  action: string;
  targetTable: string | null;
  targetId: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: string;
}

async function authFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  let token = getCachedToken();
  if (!token) {
    token = await refreshIdToken();
  }
  if (!token) {
    throw new Error("Session expirée. Veuillez vous reconnecter.");
  }

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!response.ok) {
    throw new Error(payload.error || "Erreur lors de la requête serveur.");
  }

  return payload;
}

export async function fetchCurrentUser(): Promise<{ user: StaffUser }> {
  return authFetch<{ user: StaffUser }>("/api/auth/me");
}

export async function recordLogoutEvent(): Promise<void> {
  await authFetch<{ ok: boolean }>("/api/auth/logout-event", {
    method: "POST",
  });
}

export async function fetchStaffUsers(): Promise<{ users: StaffUser[] }> {
  return authFetch<{ users: StaffUser[] }>("/api/users");
}

export async function createStaffInvite(input: {
  email: string;
  fullName: string;
  username: string;
  role: StaffRole;
  phone?: string;
  isActive: boolean;
}): Promise<{ user: StaffUser }> {
  return authFetch<{ user: StaffUser }>("/api/users", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateStaffMember(
  userId: number,
  patch: { role?: StaffRole; isActive?: boolean; phone?: string | null },
): Promise<{ user: StaffUser }> {
  return authFetch<{ user: StaffUser }>(`/api/users/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export async function fetchSystemSettings(): Promise<{
  settings: SystemSetting[];
}> {
  return authFetch<{ settings: SystemSetting[] }>("/api/settings");
}

export async function updateSystemSettingValue(
  key: string,
  value: string,
): Promise<{ setting: SystemSetting }> {
  return authFetch<{ setting: SystemSetting }>(`/api/settings/${encodeURIComponent(key)}`, {
    method: "PATCH",
    body: JSON.stringify({ value }),
  });
}

export async function fetchAuditLogs(limit = 60): Promise<{
  logs: AuditLogEntry[];
}> {
  return authFetch<{ logs: AuditLogEntry[] }>(`/api/audit-logs?limit=${limit}`);
}
