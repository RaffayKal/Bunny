import { prisma } from "../db.js";

export async function writeAuditLog(opts: {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
}) {
  return prisma.adminAuditLog.create({
    data: {
      actorId: opts.actorId,
      action: opts.action,
      targetType: opts.targetType,
      targetId: opts.targetId || "",
      details: opts.details || "",
    },
  });
}

export function serializeAuditLog(log: {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: Date;
  actor: { id: string; name: string; email: string };
}) {
  return {
    id: log.id,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    details: log.details,
    createdAt: log.createdAt.toISOString(),
    actor: { id: log.actor.id, name: log.actor.name, email: log.actor.email },
  };
}
