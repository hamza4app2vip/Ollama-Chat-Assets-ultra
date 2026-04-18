import { EventEmitter } from "events";
import { logger } from "./logger";
import {
  createSession,
  updateSession,
  getSession,
  findActiveSessionForModel,
  type DownloadSession,
} from "./sessionStore";
import { pullModelStream, modelExistsInTags, type PullProgressChunk } from "./ollamaService";

interface SpeedSample {
  bytes: number;
  timestamp: number;
}

const SPEED_WINDOW = 8;
const MIN_SAMPLES_FOR_ETA = 3;

const abortControllers = new Map<string, AbortController>();

export const downloadEvents = new EventEmitter();
downloadEvents.setMaxListeners(200);

function formatSessionForEmit(session: DownloadSession): DownloadSession {
  return { ...session };
}

function computeSpeed(samples: SpeedSample[]): number | null {
  if (samples.length < 2) return null;
  const oldest = samples[0];
  const newest = samples[samples.length - 1];
  const deltaBytes = newest.bytes - oldest.bytes;
  const deltaMs = newest.timestamp - oldest.timestamp;
  if (deltaMs <= 0) return null;
  return (deltaBytes / deltaMs) * 1000;
}

function computeAvgSpeed(startBytes: number, startTime: number, currentBytes: number): number | null {
  const elapsed = Date.now() - startTime;
  if (elapsed <= 0) return null;
  return ((currentBytes - startBytes) / elapsed) * 1000;
}

function computeEta(
  totalBytes: number | null,
  currentBytes: number,
  speedBps: number | null,
  samples: SpeedSample[]
): number | null {
  if (!totalBytes || !speedBps) return null;
  if (samples.length < MIN_SAMPLES_FOR_ETA) return null;
  const remaining = totalBytes - currentBytes;
  if (remaining <= 0) return 0;
  if (speedBps <= 0) return null;
  return remaining / speedBps;
}

export async function startModelDownload(model: string): Promise<DownloadSession> {
  const existing = findActiveSessionForModel(model);
  if (existing) {
    throw Object.assign(new Error("تنزيل هذا النموذج جارٍ بالفعل"), { code: "DUPLICATE" });
  }

  const session = createSession(model);
  const sessionId = session.sessionId;

  executeDownload(sessionId, model).catch((err) => {
    logger.error({ err, sessionId, model }, "Download executor uncaught error");
  });

  return session;
}

async function executeDownload(sessionId: string, model: string): Promise<void> {
  const ac = new AbortController();
  abortControllers.set(sessionId, ac);

  updateSession(sessionId, { status: "downloading", lastMessage: "جارٍ التحضير..." });
  emitUpdate(sessionId);

  const speedSamples: SpeedSample[] = [];
  let startTime = Date.now();
  let startBytes = 0;

  try {
    await pullModelStream(model, ac.signal, (chunk: PullProgressChunk) => {
      const current = getSession(sessionId);
      if (!current) return;

      const progressBytes = chunk.completed ?? current.progressBytes;
      const totalBytes = chunk.total ?? current.totalBytes;
      const now = Date.now();

      speedSamples.push({ bytes: progressBytes, timestamp: now });
      if (speedSamples.length > SPEED_WINDOW) speedSamples.shift();

      const speed = computeSpeed(speedSamples);
      const avgSpeed = computeAvgSpeed(startBytes, startTime, progressBytes);
      const eta = computeEta(totalBytes, progressBytes, speed, speedSamples);

      const percentComplete =
        totalBytes && totalBytes > 0 ? (progressBytes / totalBytes) * 100 : null;

      updateSession(sessionId, {
        progressBytes,
        totalBytes: totalBytes ?? null,
        percentComplete,
        speedBytesPerSec: speed,
        avgSpeedBytesPerSec: avgSpeed,
        etaSeconds: eta,
        lastMessage: chunk.status ?? null,
      });
      emitUpdate(sessionId);
    });

    const confirmed = await modelExistsInTags(model);
    if (!confirmed) {
      throw new Error("اكتمل التنزيل لكن النموذج لم يظهر في القائمة. قد يكون التحقق متأخرًا.");
    }

    const now = new Date().toISOString();
    updateSession(sessionId, {
      status: "completed",
      percentComplete: 100,
      lastMessage: "اكتمل التنزيل بنجاح",
      completedAt: now,
      speedBytesPerSec: null,
      etaSeconds: null,
    });
    emitUpdate(sessionId);
    logger.info({ sessionId, model }, "Download completed successfully");
  } catch (err: unknown) {
    const isAbort =
      (err as Error).name === "AbortError" ||
      (err as NodeJS.ErrnoException).code === "ERR_ABORTED" ||
      ac.signal.aborted;

    if (isAbort) {
      updateSession(sessionId, {
        status: "cancelled",
        lastMessage: "تم إيقاف التنزيل",
        speedBytesPerSec: null,
        etaSeconds: null,
      });
      emitUpdate(sessionId);
      logger.info({ sessionId, model }, "Download cancelled");
    } else {
      const message = err instanceof Error ? err.message : String(err);
      updateSession(sessionId, {
        status: "failed",
        errorMessage: message,
        lastMessage: "فشل التنزيل",
        speedBytesPerSec: null,
        etaSeconds: null,
      });
      emitUpdate(sessionId);
      logger.error({ err, sessionId, model }, "Download failed");
    }
  } finally {
    abortControllers.delete(sessionId);
  }
}

function emitUpdate(sessionId: string): void {
  const session = getSession(sessionId);
  if (session) {
    downloadEvents.emit(`session:${sessionId}`, formatSessionForEmit(session));
    downloadEvents.emit("any", formatSessionForEmit(session));
  }
}

export function cancelDownload(sessionId: string): boolean {
  const ac = abortControllers.get(sessionId);
  if (!ac) return false;
  ac.abort();
  return true;
}

export async function retryDownload(sessionId: string): Promise<DownloadSession | null> {
  const session = getSession(sessionId);
  if (!session) return null;
  if (session.status !== "failed" && session.status !== "cancelled") {
    throw new Error("يمكن إعادة المحاولة للتنزيلات الفاشلة أو الملغاة فقط");
  }

  const model = session.model;
  const activeExisting = findActiveSessionForModel(model);
  if (activeExisting && activeExisting.sessionId !== sessionId) {
    throw Object.assign(new Error("تنزيل هذا النموذج جارٍ بالفعل"), { code: "DUPLICATE" });
  }

  updateSession(sessionId, {
    status: "pending",
    progressBytes: 0,
    totalBytes: null,
    percentComplete: null,
    speedBytesPerSec: null,
    avgSpeedBytesPerSec: null,
    etaSeconds: null,
    lastMessage: null,
    errorMessage: null,
    completedAt: null,
  });
  emitUpdate(sessionId);

  executeDownload(sessionId, model).catch((err) => {
    logger.error({ err, sessionId, model }, "Retry executor uncaught error");
  });

  return getSession(sessionId) ?? null;
}
