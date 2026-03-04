import crypto from "crypto";
import { prisma } from "./prisma.js";

export function hashKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export function keyPrefix(key: string): string {
  return key.slice(0, 8);
}

export async function verifyApiKey(key: string): Promise<{ id: string; role: "ADMIN" } | null> {
  const prefix = keyPrefix(key);
  const row = await prisma.apiKey.findFirst({ where: { keyPrefix: prefix } });
  if (!row) return null;
  const hash = hashKey(key);
  if (hash !== row.keyHash) return null;
  await prisma.apiKey
    .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});
  return { id: row.id, role: "ADMIN" };
}
