import { prisma } from "./prisma.js";

export async function auditLog(params: {
  action: string;
  entityType?: string;
  entityId?: string;
  userId?: string;
  details?: string;
  ip?: string;
}) {
  await prisma.auditLog.create({ data: params }).catch(() => {});
}

export function getClientIp(req: { headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }): string | undefined {
  const forwarded = req.headers?.["x-forwarded-for"];
  const val = typeof forwarded === "string" ? forwarded : Array.isArray(forwarded) ? forwarded[0] : undefined;
  if (val) return val.split(",")[0]?.trim();
  const realIp = req.headers?.["x-real-ip"];
  const ip = typeof realIp === "string" ? realIp : Array.isArray(realIp) ? realIp[0] : undefined;
  return ip ?? req.socket?.remoteAddress;
}
