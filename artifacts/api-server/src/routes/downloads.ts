import { Router, type IRouter, type Request, type Response } from "express";
import { parseOllamaCommand } from "../lib/commandParser";
import {
  startModelDownload,
  cancelDownload,
  retryDownload,
  downloadEvents,
} from "../lib/downloadManager";
import {
  getAllSessions,
  getSession,
  deleteSession,
  type DownloadSession,
} from "../lib/sessionStore";

const router: IRouter = Router();

router.get("/downloads", async (_req: Request, res: Response): Promise<void> => {
  const sessions = getAllSessions();
  res.json(sessions);
});

router.post("/downloads/parse", async (req: Request, res: Response): Promise<void> => {
  const { input } = req.body as { input?: string };
  if (typeof input !== "string") {
    res.status(400).json({ error: "حقل 'input' مطلوب" });
    return;
  }
  const result = parseOllamaCommand(input);
  if (!result.valid) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

router.post("/downloads/start", async (req: Request, res: Response): Promise<void> => {
  const { model } = req.body as { model?: string };
  if (!model || typeof model !== "string") {
    res.status(400).json({ error: "حقل 'model' مطلوب" });
    return;
  }
  try {
    const session = await startModelDownload(model.trim());
    res.json(session);
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === "DUPLICATE") {
      res.status(409).json({ error: (err as Error).message });
      return;
    }
    req.log.error({ err }, "Failed to start download");
    res.status(400).json({ error: (err as Error).message ?? "فشل بدء التنزيل" });
  }
});

router.get("/downloads/:sessionId", async (req: Request, res: Response): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId)
    ? req.params.sessionId[0]
    : req.params.sessionId;
  const session = getSession(raw);
  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }
  res.json(session);
});

router.get("/downloads/:sessionId/stream", (req: Request, res: Response): void => {
  const raw = Array.isArray(req.params.sessionId)
    ? req.params.sessionId[0]
    : req.params.sessionId;

  const session = getSession(raw);
  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  const sendEvent = (data: DownloadSession): void => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent(session);

  const listener = (updated: DownloadSession): void => {
    if (updated.sessionId === raw) {
      sendEvent(updated);
      if (updated.status === "completed" || updated.status === "failed" || updated.status === "cancelled") {
        cleanup();
        res.end();
      }
    }
  };

  downloadEvents.on("any", listener);

  const cleanup = (): void => {
    downloadEvents.off("any", listener);
  };

  req.on("close", cleanup);
  req.on("error", cleanup);
});

router.post("/downloads/:sessionId/cancel", async (req: Request, res: Response): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId)
    ? req.params.sessionId[0]
    : req.params.sessionId;
  const session = getSession(raw);
  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }
  cancelDownload(raw);
  await new Promise<void>((resolve) => setTimeout(resolve, 200));
  const updated = getSession(raw);
  res.json(updated ?? session);
});

router.post("/downloads/:sessionId/retry", async (req: Request, res: Response): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId)
    ? req.params.sessionId[0]
    : req.params.sessionId;
  try {
    const session = await retryDownload(raw);
    if (!session) {
      res.status(404).json({ error: "الجلسة غير موجودة" });
      return;
    }
    res.json(session);
  } catch (err: unknown) {
    req.log.error({ err }, "Failed to retry download");
    res.status(400).json({ error: (err as Error).message ?? "فشل إعادة المحاولة" });
  }
});

router.delete("/downloads/:sessionId/dismiss", async (req: Request, res: Response): Promise<void> => {
  const raw = Array.isArray(req.params.sessionId)
    ? req.params.sessionId[0]
    : req.params.sessionId;
  const session = getSession(raw);
  if (!session) {
    res.status(404).json({ error: "الجلسة غير موجودة" });
    return;
  }
  if (session.status === "pending" || session.status === "downloading") {
    res.status(400).json({ error: "لا يمكن إزالة تنزيل نشط. أوقفه أولاً." });
    return;
  }
  deleteSession(raw);
  res.sendStatus(204);
});

export default router;
