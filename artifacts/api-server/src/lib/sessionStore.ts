import fs from "fs";
import path from "path";
import { logger } from "./logger";

export type DownloadStatus =
  | "pending"
  | "downloading"
  | "completed"
  | "failed"
  | "cancelled";

export interface DownloadSession {
  sessionId: string;
  model: string;
  status: DownloadStatus;
  progressBytes: number;
  totalBytes: number | null;
  percentComplete: number | null;
  speedBytesPerSec: number | null;
  avgSpeedBytesPerSec: number | null;
  etaSeconds: number | null;
  lastMessage: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

const DATA_DIR = process.env.DATA_DIR ?? path.resolve(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "downloads.json");

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadFromDisk(): Map<string, DownloadSession> {
  ensureDataDir();
  const map = new Map<string, DownloadSession>();
  if (!fs.existsSync(STORE_PATH)) return map;
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf-8");
    const arr: DownloadSession[] = JSON.parse(raw);
    for (const s of arr) {
      map.set(s.sessionId, s);
    }
  } catch (err) {
    logger.warn({ err }, "Failed to load session store from disk");
  }
  return map;
}

function saveToDisk(store: Map<string, DownloadSession>): void {
  ensureDataDir();
  try {
    const arr = Array.from(store.values());
    fs.writeFileSync(STORE_PATH, JSON.stringify(arr, null, 2), "utf-8");
  } catch (err) {
    logger.error({ err }, "Failed to save session store to disk");
  }
}

const sessions: Map<string, DownloadSession> = loadFromDisk();

export function getSession(sessionId: string): DownloadSession | undefined {
  return sessions.get(sessionId);
}

export function getAllSessions(): DownloadSession[] {
  return Array.from(sessions.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function findActiveSessionForModel(model: string): DownloadSession | undefined {
  const normalized = model.toLowerCase();
  for (const s of sessions.values()) {
    if (
      s.model.toLowerCase() === normalized &&
      (s.status === "pending" || s.status === "downloading")
    ) {
      return s;
    }
  }
  return undefined;
}

export function createSession(model: string): DownloadSession {
  const sessionId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const session: DownloadSession = {
    sessionId,
    model,
    status: "pending",
    progressBytes: 0,
    totalBytes: null,
    percentComplete: null,
    speedBytesPerSec: null,
    avgSpeedBytesPerSec: null,
    etaSeconds: null,
    lastMessage: null,
    errorMessage: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  sessions.set(sessionId, session);
  saveToDisk(sessions);
  return session;
}

export function updateSession(
  sessionId: string,
  updates: Partial<DownloadSession>
): DownloadSession | null {
  const session = sessions.get(sessionId);
  if (!session) return null;
  const updated: DownloadSession = {
    ...session,
    ...updates,
    sessionId,
    updatedAt: new Date().toISOString(),
  };
  sessions.set(sessionId, updated);
  saveToDisk(sessions);
  return updated;
}

export function deleteSession(sessionId: string): boolean {
  if (!sessions.has(sessionId)) return false;
  sessions.delete(sessionId);
  saveToDisk(sessions);
  return true;
}

export function recoverStaleActiveSessions(): void {
  let changed = false;
  for (const [id, session] of sessions.entries()) {
    if (session.status === "pending" || session.status === "downloading") {
      sessions.set(id, {
        ...session,
        status: "failed",
        errorMessage: "تعذّر استئناف التنزيل بعد إعادة تشغيل الخادم",
        updatedAt: new Date().toISOString(),
      });
      changed = true;
    }
  }
  if (changed) saveToDisk(sessions);
}
