import { env } from "../env.js";

let override: string | null = null;

export function getJwtSecret(): string {
  return override ?? env.JWT_SECRET;
}

export function setJwtSecretOverride(secret: string | null) {
  override = secret;
}

export async function loadJwtSecretOverride(prisma: { systemConfig: { findUnique: (args: { where: { key: string } }) => Promise<{ value: string } | null> } }) {
  const row = await prisma.systemConfig.findUnique({ where: { key: "jwt_secret_override" } });
  if (row?.value) override = row.value;
}
