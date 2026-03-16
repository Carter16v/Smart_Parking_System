import { env } from "../env.js";
import { prisma } from "./prisma.js";

type DeviceTokenPayload = {
  userId: string;
  token: string;
  platform: string;
  updatedAt: string;
};

const TOKEN_SOURCE = "push_token";
const TOKEN_EVENT = "register";

function parseTokenPayload(raw: string | null | undefined): DeviceTokenPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.userId || !parsed.token) return null;
    return parsed as DeviceTokenPayload;
  } catch {
    return null;
  }
}

export async function registerDeviceToken(params: {
  userId: string;
  token: string;
  platform: string;
}) {
  const payload: DeviceTokenPayload = {
    userId: params.userId,
    token: params.token,
    platform: params.platform,
    updatedAt: new Date().toISOString(),
  };
  const existing = await prisma.webhookLog.findFirst({
    where: {
      source: TOKEN_SOURCE,
      event: TOKEN_EVENT,
      status: "ACTIVE",
      payload: { contains: `"token":"${params.token}"` },
    },
    select: { id: true },
  });
  if (existing) {
    await prisma.webhookLog.update({
      where: { id: existing.id },
      data: {
        payload: JSON.stringify(payload),
        response: `user:${params.userId}`,
      },
    });
    return;
  }
  await prisma.webhookLog.create({
    data: {
      source: TOKEN_SOURCE,
      event: TOKEN_EVENT,
      payload: JSON.stringify(payload),
      status: "ACTIVE",
      response: `user:${params.userId}`,
    },
  });
}

export async function unregisterDeviceToken(params: { userId: string; token: string }) {
  await prisma.webhookLog.updateMany({
    where: {
      source: TOKEN_SOURCE,
      event: TOKEN_EVENT,
      status: "ACTIVE",
      payload: { contains: `"token":"${params.token}"` },
      response: `user:${params.userId}`,
    },
    data: {
      status: "INACTIVE",
      response: `user:${params.userId}:removed`,
    },
  });
}

export async function listUserDeviceTokens(userId: string) {
  const logs = await prisma.webhookLog.findMany({
    where: {
      source: TOKEN_SOURCE,
      event: TOKEN_EVENT,
      status: "ACTIVE",
      response: `user:${userId}`,
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const dedup = new Set<string>();
  const tokens: string[] = [];
  for (const log of logs) {
    const payload = parseTokenPayload(log.payload);
    if (!payload?.token) continue;
    if (dedup.has(payload.token)) continue;
    dedup.add(payload.token);
    tokens.push(payload.token);
  }
  return tokens;
}

export async function sendPushToUser(params: {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}) {
  const tokens = await listUserDeviceTokens(params.userId);
  if (tokens.length === 0) return { sent: 0, failed: 0, reason: "no_tokens" as const };

  const key = env.FCM_SERVER_KEY?.trim();
  if (!key) {
    await prisma.webhookLog.create({
      data: {
        source: "push",
        event: "missing_fcm_key",
        payload: JSON.stringify({
          userId: params.userId,
          title: params.title,
          body: params.body,
          tokenCount: tokens.length,
        }),
        status: "FAILED",
        response: "FCM_SERVER_KEY missing",
      },
    }).catch(() => {});
    return { sent: 0, failed: tokens.length, reason: "missing_key" as const };
  }

  let sent = 0;
  let failed = 0;
  for (const token of tokens) {
    try {
      const resp = await fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `key=${key}`,
        },
        body: JSON.stringify({
          to: token,
          notification: {
            title: params.title,
            body: params.body,
          },
          data: params.data ?? {},
          priority: "high",
        }),
      });
      if (!resp.ok) {
        failed += 1;
        continue;
      }
      sent += 1;
    } catch {
      failed += 1;
    }
  }

  await prisma.webhookLog.create({
    data: {
      source: "push",
      event: "dispatch",
      payload: JSON.stringify({
        userId: params.userId,
        title: params.title,
        body: params.body,
        tokenCount: tokens.length,
      }),
      status: failed > 0 ? "PARTIAL" : "SUCCESS",
      response: `sent:${sent};failed:${failed}`,
    },
  }).catch(() => {});

  return { sent, failed, reason: "ok" as const };
}
