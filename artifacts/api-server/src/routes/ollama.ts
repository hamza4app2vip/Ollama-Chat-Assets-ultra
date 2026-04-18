import { Router, type IRouter, type Request, type Response } from "express";
import { checkOllamaOnline, listModels } from "../lib/ollamaService";

const router: IRouter = Router();

router.get("/ollama/status", async (req: Request, res: Response): Promise<void> => {
  try {
    const online = await checkOllamaOnline();
    if (!online) {
      res.json({ online: false, message: "Ollama غير متصل", modelCount: 0 });
      return;
    }
    const models = await listModels();
    res.json({
      online: true,
      message: `${models.length} نموذج متاح`,
      modelCount: models.length,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to get Ollama status");
    res.json({ online: false, message: "تعذّر الاتصال بـ Ollama", modelCount: 0 });
  }
});

router.get("/ollama/tags", async (req: Request, res: Response): Promise<void> => {
  try {
    const models = await listModels();
    res.json({ models });
  } catch (err) {
    req.log.error({ err }, "Failed to list Ollama models");
    res.status(503).json({ error: "تعذّر جلب قائمة النماذج. تأكد أن Ollama يعمل." });
  }
});

export default router;
