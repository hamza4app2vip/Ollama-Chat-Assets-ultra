import { logger } from "./logger";

const OLLAMA_BASE = process.env.OLLAMA_HOST ?? "http://localhost:11434";

export interface OllamaModelInfo {
  name: string;
  size: number;
  modifiedAt: string;
}

export async function checkOllamaOnline(): Promise<boolean> {
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listModels(): Promise<OllamaModelInfo[]> {
  const res = await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Ollama API error: ${res.status}`);
  const data = await res.json() as { models?: Array<{ name: string; size: number; modified_at: string }> };
  if (!data.models) return [];
  return data.models.map((m) => ({
    name: m.name,
    size: m.size,
    modifiedAt: m.modified_at,
  }));
}

export interface PullProgressChunk {
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
  error?: string;
}

export async function pullModelStream(
  model: string,
  abortSignal: AbortSignal,
  onChunk: (chunk: PullProgressChunk) => void
): Promise<void> {
  const res = await fetch(`${OLLAMA_BASE}/api/pull`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: model, stream: true }),
    signal: abortSignal,
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Ollama pull failed (${res.status}): ${body}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const chunk = JSON.parse(trimmed) as PullProgressChunk;
          onChunk(chunk);
          if (chunk.error) {
            throw new Error(chunk.error);
          }
        } catch (parseErr) {
          if ((parseErr as Error).message && !(parseErr instanceof SyntaxError)) {
            throw parseErr;
          }
          logger.warn({ line: trimmed }, "Failed to parse Ollama chunk");
        }
      }
    }

    if (buffer.trim()) {
      try {
        const chunk = JSON.parse(buffer) as PullProgressChunk;
        onChunk(chunk);
      } catch { /* ignore trailing parse errors */ }
    }
  } finally {
    reader.releaseLock();
  }
}

export async function modelExistsInTags(model: string): Promise<boolean> {
  try {
    const models = await listModels();
    const normalized = model.toLowerCase();
    return models.some(
      (m) => m.name.toLowerCase() === normalized ||
        m.name.toLowerCase().startsWith(normalized + ":")
    );
  } catch {
    return false;
  }
}
