import { desc, eq, or, sql } from "drizzle-orm";
import { db } from "./index.ts";
import { auditLog, systemSettings, users, type UserRecord } from "./schema.ts";

export type StaffRole = "admin" | "supervisor" | "cashier" | "agent";

const ALLOWED_ROLES: ReadonlySet<StaffRole> = new Set([
  "admin",
  "supervisor",
  "cashier",
  "agent",
]);

function getBootstrapAdminEmail(): string {
  return (process.env.BOOTSTRAP_ADMIN_EMAIL || "kemyfed@gmail.com")
    .trim()
    .toLowerCase();
}

function buildSafeUsername(email: string, uid: string): string {
  const local = email.split("@")[0]?.replace(/[^a-zA-Z0-9_.-]/g, "") || "staff";
  const suffix = uid.slice(0, 6).replace(/[^a-zA-Z0-9]/g, "") || "user";
  return `${local.slice(0, 40)}_${suffix}`.toLowerCase();
}

export async function syncAuthenticatedUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  ipAddress?: string | null;
}): Promise<UserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName =
    params.displayName?.trim() || normalizedEmail.split("@")[0] || "Utilisateur KAPOTAB";

  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(users)
        .where(or(eq(users.uid, params.uid), eq(users.email, normalizedEmail)));

      const existingByUid = existingRows.find((r) => r.uid === params.uid);
      const existingByEmail = existingRows.find(
        (r) => r.email.toLowerCase() === normalizedEmail,
      );
      const existing = existingByUid ?? existingByEmail;

      const activeAdmins = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(sql`${users.role} = 'admin' AND ${users.isActive} = true`);
      const hasActiveAdmin = (activeAdmins[0]?.count ?? 0) > 0;
      const isBootstrapAdmin =
        !hasActiveAdmin || normalizedEmail === getBootstrapAdminEmail();

      let syncedUser: UserRecord;
      let auditAction = "AUTH_LOGIN";

      if (existing) {
        const nextRole: StaffRole =
          existing.role === "admin" || (!hasActiveAdmin && isBootstrapAdmin)
            ? "admin"
            : existing.role;
        const nextActive =
          existing.isActive || (!hasActiveAdmin && isBootstrapAdmin);

        const updated = await tx
          .update(users)
          .set({
            uid: params.uid,
            email: normalizedEmail,
            fullName: existing.fullName || displayName,
            role: nextRole,
            isActive: nextActive,
            lastLoginAt: new Date(),
          })
          .where(eq(users.id, existing.id))
          .returning();

        syncedUser = updated[0];
        if (existing.uid.startsWith("pending:")) {
          auditAction = "AUTH_INVITED_USER_ACTIVATED_LOGIN";
        }
      } else {
        const assignedRole: StaffRole = isBootstrapAdmin ? "admin" : "cashier";
        const assignedActive = isBootstrapAdmin;
        const username = buildSafeUsername(normalizedEmail, params.uid);

        const inserted = await tx
          .insert(users)
          .values({
            uid: params.uid,
            email: normalizedEmail,
            fullName: displayName,
            username,
            role: assignedRole,
            isActive: assignedActive,
            lastLoginAt: new Date(),
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email: normalizedEmail,
              lastLoginAt: new Date(),
            },
          })
          .returning();

        syncedUser = inserted[0];
        auditAction = assignedActive
          ? "AUTH_BOOTSTRAP_ADMIN_CREATED"
          : "AUTH_PENDING_USER_REGISTERED";
      }

      await tx.insert(auditLog).values({
        actorUserId: syncedUser.id,
        actorEmail: syncedUser.email,
        action: auditAction,
        targetTable: "users",
        targetId: String(syncedUser.id),
        details: {
          role: syncedUser.role,
          isActive: syncedUser.isActive,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return syncedUser;
    });
  } catch (error) {
    console.error("Failed to sync authenticated user:", error);
    throw new Error("Erreur lors de la synchronisation du compte utilisateur.", {
      cause: error,
    });
  }
}

export async function recordAuthEvent(params: {
  actorUserId: number;
  actorEmail: string;
  action: string;
  ipAddress?: string | null;
}) {
  try {
    await db.insert(auditLog).values({
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail,
      action: params.action,
      targetTable: "users",
      targetId: String(params.actorUserId),
      details: {},
      ipAddress: params.ipAddress ?? null,
    });
  } catch (error) {
    console.error("Failed to record auth event:", error);
    throw new Error("Erreur lors de l'enregistrement de l'événement d'audit.", {
      cause: error,
    });
  }
}

export async function listStaffUsers(): Promise<UserRecord[]> {
  try {
    return await db.select().from(users).orderBy(users.id);
  } catch (error) {
    console.error("Failed to list staff users:", error);
    throw new Error("Impossible de charger la liste du personnel.", {
      cause: error,
    });
  }
}

export async function inviteStaffUser(params: {
  email: string;
  fullName: string;
  username: string;
  role: StaffRole;
  phone?: string;
  isActive: boolean;
  actor: UserRecord;
  ipAddress?: string | null;
}): Promise<UserRecord> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const normalizedUsername = params.username.trim().toLowerCase();
  const fullName = params.fullName.trim();

  if (!ALLOWED_ROLES.has(params.role)) {
    throw new Error("Rôle invalide.");
  }

  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(users)
        .values({
          uid: `pending:${normalizedEmail}`,
          email: normalizedEmail,
          fullName,
          username: normalizedUsername,
          role: params.role,
          phone: params.phone?.trim() || null,
          isActive: params.isActive,
        })
        .returning();

      const created = inserted[0];

      await tx.insert(auditLog).values({
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        action: "STAFF_USER_CREATED",
        targetTable: "users",
        targetId: String(created.id),
        details: {
          invitedEmail: created.email,
          role: created.role,
          isActive: created.isActive,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return created;
    });
  } catch (error: unknown) {
    const pgError = error as { code?: string };
    if (pgError?.code === "23505") {
      throw new Error("Cet e-mail ou nom d'utilisateur existe déjà.");
    }
    console.error("Failed to invite staff user:", error);
    throw new Error("Impossible de créer le compte membre du personnel.", {
      cause: error,
    });
  }
}

export async function updateStaffUser(params: {
  targetUserId: number;
  role?: StaffRole;
  isActive?: boolean;
  phone?: string | null;
  memberId?: number | null;
  actor: UserRecord;
  ipAddress?: string | null;
}): Promise<UserRecord> {
  if (params.role !== undefined && !ALLOWED_ROLES.has(params.role)) {
    throw new Error("Rôle invalide.");
  }

  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(users)
        .where(eq(users.id, params.targetUserId));

      const target = existingRows[0];
      if (!target) {
        throw new Error("NOT_FOUND");
      }

      const nextRole = params.role ?? target.role;
      const nextActive = params.isActive ?? target.isActive;

      if (
        target.id === params.actor.id &&
        (nextActive === false || nextRole !== "admin")
      ) {
        throw new Error("SELF_LOCKOUT");
      }

      if (target.role === "admin" && target.isActive && (!nextActive || nextRole !== "admin")) {
        const activeAdmins = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(sql`${users.role} = 'admin' AND ${users.isActive} = true`);
        if ((activeAdmins[0]?.count ?? 0) <= 1) {
          throw new Error("LAST_ADMIN");
        }
      }

      const updated = await tx
        .update(users)
        .set({
          role: nextRole,
          isActive: nextActive,
          phone: params.phone !== undefined ? params.phone : target.phone,
          memberId: params.memberId !== undefined ? params.memberId : target.memberId,
        })
        .where(eq(users.id, target.id))
        .returning();

      const result = updated[0];

      await tx.insert(auditLog).values({
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        action: "STAFF_USER_UPDATED",
        targetTable: "users",
        targetId: String(result.id),
        details: {
          previous: {
            role: target.role,
            isActive: target.isActive,
            memberId: target.memberId,
          },
          next: {
            role: result.role,
            isActive: result.isActive,
            memberId: result.memberId,
          },
        },
        ipAddress: params.ipAddress ?? null,
      });

      return result;
    });
  } catch (error) {
    if (error instanceof Error && ["NOT_FOUND", "SELF_LOCKOUT", "LAST_ADMIN"].includes(error.message)) {
      throw error;
    }
    console.error("Failed to update staff user:", error);
    throw new Error("Impossible de mettre à jour cet utilisateur.", {
      cause: error,
    });
  }
}

export async function listSystemSettings() {
  try {
    return await db.select().from(systemSettings).orderBy(systemSettings.id);
  } catch (error) {
    console.error("Failed to list system settings:", error);
    throw new Error("Impossible de charger les paramètres de la coopérative.", {
      cause: error,
    });
  }
}

export async function updateSystemSetting(params: {
  key: string;
  value: string;
  actor: UserRecord;
  ipAddress?: string | null;
}) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, params.key));

      if (!existing[0]) {
        throw new Error("NOT_FOUND");
      }

      const updated = await tx
        .update(systemSettings)
        .set({
          value: params.value,
          updatedBy: params.actor.id,
          updatedAt: new Date(),
        })
        .where(eq(systemSettings.key, params.key))
        .returning();

      await tx.insert(auditLog).values({
        actorUserId: params.actor.id,
        actorEmail: params.actor.email,
        action: "SYSTEM_SETTING_UPDATED",
        targetTable: "system_settings",
        targetId: params.key,
        details: {
          previousValue: existing[0].value,
          newValue: params.value,
        },
        ipAddress: params.ipAddress ?? null,
      });

      return updated[0];
    });
  } catch (error) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      throw error;
    }
    console.error("Failed to update system setting:", error);
    throw new Error("Impossible de mettre à jour le paramètre.", {
      cause: error,
    });
  }
}

export async function listAuditLogs(limit = 50) {
  try {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return await db
      .select()
      .from(auditLog)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(safeLimit);
  } catch (error) {
    console.error("Failed to list audit logs:", error);
    throw new Error("Impossible de charger le journal d'audit.", {
      cause: error,
    });
  }
}
