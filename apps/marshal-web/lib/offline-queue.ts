"use client";

import { api, getDeviceId, type Violation } from "./api";

type CreateViolationPayload = {
  sessionId?: string;
  zoneId?: string;
  plateNumber?: string;
  reason: string;
  violationType?: string;
  fineAmountCents?: number;
  notes?: string;
  photoUrl?: string;
  latitude?: number;
  longitude?: number;
  deviceId?: string;
};

type MarkPaidPayload = {
  violationId: string;
};

type OfflineAction =
  | {
      id: string;
      kind: "create_violation";
      payload: CreateViolationPayload;
      createdAt: string;
      retries: number;
    }
  | {
      id: string;
      kind: "mark_violation_paid";
      payload: MarkPaidPayload;
      createdAt: string;
      retries: number;
    };

const OFFLINE_QUEUE_KEY = "rl_parking_offline_queue";
const OFFLINE_QUEUE_CHANGED = "offline-queue-changed";

function readQueue(): OfflineAction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as OfflineAction[];
  } catch {
    return [];
  }
}

function writeQueue(items: OfflineAction[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(OFFLINE_QUEUE_CHANGED));
}

export function getOfflineQueueCount(): number {
  return readQueue().length;
}

function makeId(): string {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function enqueueCreateViolation(payload: CreateViolationPayload) {
  const queue = readQueue();
  queue.push({
    id: makeId(),
    kind: "create_violation",
    payload: { ...payload, deviceId: payload.deviceId ?? getDeviceId() },
    createdAt: new Date().toISOString(),
    retries: 0,
  });
  writeQueue(queue);
}

export function enqueueMarkViolationPaid(payload: MarkPaidPayload) {
  const queue = readQueue();
  const hasDuplicate = queue.some(
    (item) => item.kind === "mark_violation_paid" && item.payload.violationId === payload.violationId
  );
  if (hasDuplicate) return;
  queue.push({
    id: makeId(),
    kind: "mark_violation_paid",
    payload,
    createdAt: new Date().toISOString(),
    retries: 0,
  });
  writeQueue(queue);
}

async function runAction(action: OfflineAction) {
  if (action.kind === "create_violation") {
    await api<Violation>("/api/violations", {
      method: "POST",
      body: JSON.stringify(action.payload),
    });
    return;
  }
  await api(`/api/violations/${action.payload.violationId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: "PAID" }),
  });
}

export async function flushOfflineQueue(): Promise<{ sent: number; remaining: number }> {
  if (typeof window === "undefined") return { sent: 0, remaining: 0 };
  if (!navigator.onLine) return { sent: 0, remaining: getOfflineQueueCount() };

  const current = readQueue();
  if (current.length === 0) return { sent: 0, remaining: 0 };

  const remaining: OfflineAction[] = [];
  let sent = 0;

  for (const action of current) {
    try {
      await runAction(action);
      sent += 1;
    } catch {
      remaining.push({ ...action, retries: action.retries + 1 });
    }
  }

  writeQueue(remaining);
  return { sent, remaining: remaining.length };
}

export function onOfflineQueueChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(OFFLINE_QUEUE_CHANGED, listener);
  return () => window.removeEventListener(OFFLINE_QUEUE_CHANGED, listener);
}
