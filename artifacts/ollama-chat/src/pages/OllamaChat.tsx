import { useState, useRef, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetOllamaStatus,
  useListOllamaModels,
  useListDownloads,
  useParseOllamaCommand,
  useStartDownload,
  useCancelDownload,
  useRetryDownload,
  useDismissDownload,
  getListDownloadsQueryKey,
  getListOllamaModelsQueryKey,
} from "@workspace/api-client-react";
import { formatBytes, formatSpeed, formatEta, formatText, escapeHtml, statusLabel } from "@/lib/formatters";
import type { DownloadSession } from "@workspace/api-client-react";

const OLLAMA_CHAT = "http://localhost:11434";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  images?: string[];
  imageBase64?: string;
}

function LoadingDots() {
  return (
    <span className="inline-flex gap-1 items-center">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--oc-text-muted)]"
          style={{ animation: `bounce-dot 0.8s ${i * 0.15}s infinite` }}
        />
      ))}
    </span>
  );
}

function DownloadCard({
  session,
  onUseModel,
}: {
  session: DownloadSession;
  onUseModel: (model: string) => void;
}) {
  const qc = useQueryClient();
  const cancelMut = useCancelDownload();
  const retryMut = useRetryDownload();
  const dismissMut = useDismissDownload();

  const handleCancel = () => {
    cancelMut.mutate(
      { sessionId: session.sessionId },
      { onSuccess: () => qc.invalidateQueries({ queryKey: getListDownloadsQueryKey() }) }
    );
  };

  const handleRetry = () => {
    retryMut.mutate(
      { sessionId: session.sessionId },
      { onSuccess: () => qc.invalidateQueries({ queryKey: getListDownloadsQueryKey() }) }
    );
  };

  const handleDismiss = () => {
    dismissMut.mutate(
      { sessionId: session.sessionId },
      { onSuccess: () => qc.invalidateQueries({ queryKey: getListDownloadsQueryKey() }) }
    );
  };

  const statusColors: Record<string, string> = {
    pending: "text-[var(--oc-text-muted)]",
    downloading: "text-[var(--oc-accent)]",
    completed: "text-[var(--success)]",
    failed: "text-[var(--danger)]",
    cancelled: "text-[var(--oc-text-muted)]",
  };

  const pct = session.percentComplete ?? 0;

  return (
    <div
      data-testid={`card-download-${session.sessionId}`}
      className="glass rounded-xl p-3 flex flex-col gap-2 text-xs"
      dir="rtl"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="font-mono text-[var(--oc-text)] text-[11px] truncate max-w-[140px]"
          title={session.model}
        >
          {session.model}
        </span>
        <span className={`font-medium text-[10px] shrink-0 ${statusColors[session.status] ?? "text-[var(--oc-text-muted)]"}`}>
          {statusLabel(session.status)}
        </span>
      </div>

      {(session.status === "downloading" || session.status === "completed") && (
        <div className="w-full h-1.5 rounded-full bg-[var(--glass-border)] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${Math.min(100, pct)}%`,
              background: session.status === "completed"
                ? "var(--success)"
                : "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))",
            }}
          />
        </div>
      )}

      {session.status === "downloading" && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[var(--oc-text-muted)] text-[10px]">
          <span>التقدم: <span className="text-[var(--oc-text)]">{pct.toFixed(1)}%</span></span>
          <span>السرعة: <span className="text-[var(--oc-text)]">{formatSpeed(session.speedBytesPerSec)}</span></span>
          <span>محمّل: <span className="text-[var(--oc-text)]">{formatBytes(session.progressBytes)}</span></span>
          <span>المتبقي: <span className="text-[var(--oc-text)]">{formatBytes((session.totalBytes ?? 0) - session.progressBytes)}</span></span>
          {session.totalBytes && (
            <span>الحجم: <span className="text-[var(--oc-text)]">{formatBytes(session.totalBytes)}</span></span>
          )}
          <span>ETA: <span className="text-[var(--oc-text)]">{formatEta(session.etaSeconds)}</span></span>
        </div>
      )}

      {session.lastMessage && session.status === "downloading" && (
        <p className="text-[var(--oc-text-muted)] text-[10px] truncate">{session.lastMessage}</p>
      )}

      {session.errorMessage && (
        <p className="text-[var(--danger)] text-[10px] leading-tight">{session.errorMessage}</p>
      )}

      <div className="flex flex-wrap gap-1.5 mt-0.5">
        {(session.status === "downloading" || session.status === "pending") && (
          <button
            data-testid={`button-cancel-${session.sessionId}`}
            onClick={handleCancel}
            disabled={cancelMut.isPending}
            className="px-2.5 py-1 rounded-lg text-[10px] font-medium text-[var(--danger)] border border-[rgba(248,113,113,0.3)] bg-[rgba(248,113,113,0.08)] hover:bg-[rgba(248,113,113,0.15)] transition-colors disabled:opacity-50"
          >
            إيقاف
          </button>
        )}
        {(session.status === "failed" || session.status === "cancelled") && (
          <button
            data-testid={`button-retry-${session.sessionId}`}
            onClick={handleRetry}
            disabled={retryMut.isPending}
            className="px-2.5 py-1 rounded-lg text-[10px] font-medium text-[var(--oc-accent)] border border-[rgba(108,143,255,0.3)] bg-[rgba(108,143,255,0.08)] hover:bg-[rgba(108,143,255,0.15)] transition-colors disabled:opacity-50"
          >
            إعادة المحاولة
          </button>
        )}
        {session.status === "completed" && (
          <button
            data-testid={`button-use-model-${session.sessionId}`}
            onClick={() => onUseModel(session.model)}
            className="px-2.5 py-1 rounded-lg text-[10px] font-medium text-white border-0"
            style={{ background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))" }}
          >
            استخدام
          </button>
        )}
        {(session.status === "completed" || session.status === "failed" || session.status === "cancelled") && (
          <button
            data-testid={`button-dismiss-${session.sessionId}`}
            onClick={handleDismiss}
            disabled={dismissMut.isPending}
            className="px-2.5 py-1 rounded-lg text-[10px] font-medium text-[var(--oc-text-muted)] border border-[var(--glass-border)] bg-[var(--glass)] hover:text-[var(--oc-text)] transition-colors disabled:opacity-50"
          >
            إزالة
          </button>
        )}
      </div>
    </div>
  );
}

export default function OllamaChat() {
  const qc = useQueryClient();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [thinkingEnabled, setThinkingEnabled] = useState(false);
  const [visionEnabled, setVisionEnabled] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string | null>(null);
  const [imagePreviewSrc, setImagePreviewSrc] = useState<string | null>(null);
  const [imageName, setImageName] = useState("");
  const [commandInput, setCommandInput] = useState("");
  const [commandError, setCommandError] = useState("");
  const [streamingContent, setStreamingContent] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const statusQuery = useGetOllamaStatus({ query: { refetchInterval: 10000 } });
  const modelsQuery = useListOllamaModels({ query: { refetchInterval: 15000 } });
  const downloadsQuery = useListDownloads({ query: { refetchInterval: 2000 } });

  const parseMut = useParseOllamaCommand();
  const startMut = useStartDownload();

  const models = modelsQuery.data?.models ?? [];
  const downloads = downloadsQuery.data ?? [];
  const ollamaOnline = statusQuery.data?.online ?? false;
  const statusMessage = statusQuery.data?.message ?? "يتصل...";

  useEffect(() => {
    if (models.length > 0 && !selectedModel) {
      setSelectedModel(models[0].name);
    }
  }, [models, selectedModel]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  const autoResizeTextarea = useCallback(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 160) + "px";
    }
  }, []);

  const handleSend = useCallback(async () => {
    const text = inputValue.trim();
    if (!text && !imageBase64) return;
    if (generating) return;
    if (!selectedModel) return;

    const userMsg: ChatMessage = {
      role: "user",
      content: text,
      images: imageBase64 && visionEnabled ? [imageBase64] : undefined,
      imageBase64: imageBase64 ?? undefined,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setImageBase64(null);
    setImageMimeType(null);
    setImagePreviewSrc(null);
    setImageName("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    setGenerating(true);
    setStreamingContent("");

    const ac = new AbortController();
    abortRef.current = ac;

    const history: ChatMessage[] = [...messages, userMsg];
    const apiMessages = history.map((m) => ({
      role: m.role,
      content: m.content,
      images: m.images,
    }));

    if (thinkingEnabled) {
      apiMessages.unshift({ role: "system", content: "<|think|>" });
    }

    let fullText = "";

    try {
      const res = await fetch(`${OLLAMA_CHAT}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: selectedModel, messages: apiMessages, stream: true }),
        signal: ac.signal,
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const chunk = JSON.parse(line) as { message?: { content?: string } };
            const delta = chunk.message?.content ?? "";
            if (!delta) continue;
            fullText += delta;
            setStreamingContent(fullText);
          } catch { /* ignore */ }
        }
      }

      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: fullText },
      ]);
      setStreamingContent("");
    } catch (err: unknown) {
      if ((err as Error).name === "AbortError") {
        if (fullText) {
          setMessages((prev) => [...prev, { role: "assistant", content: fullText }]);
        } else {
          setMessages((prev) => [
            ...prev,
            { role: "assistant", content: "⏹ تم الإيقاف" },
          ]);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: "❌ خطأ في الاتصال بالنموذج. تأكد أن Ollama يعمل." },
        ]);
      }
      setStreamingContent("");
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  }, [inputValue, imageBase64, visionEnabled, generating, selectedModel, messages, thinkingEnabled]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleStopGeneration = () => {
    abortRef.current?.abort();
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageMimeType(file.type);
    setImageName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      setImageBase64(result.split(",")[1]);
      setImagePreviewSrc(result);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveImage = () => {
    setImageBase64(null);
    setImageMimeType(null);
    setImagePreviewSrc(null);
    setImageName("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleNewChat = () => {
    setMessages([]);
    setStreamingContent("");
    handleRemoveImage();
  };

  const handleCommandSubmit = async () => {
    const input = commandInput.trim();
    if (!input) return;
    setCommandError("");

    parseMut.mutate(
      { data: { input } },
      {
        onSuccess: (result) => {
          if (!result.valid || !result.normalizedModel) {
            setCommandError(result.validationErrors?.join(" — ") ?? "أمر غير صالح");
            return;
          }
          startMut.mutate(
            { data: { model: result.normalizedModel } },
            {
              onSuccess: () => {
                setCommandInput("");
                setCommandError("");
                qc.invalidateQueries({ queryKey: getListDownloadsQueryKey() });
              },
              onError: (err: unknown) => {
                const msg = (err as { data?: { error?: string } })?.data?.error
                  ?? (err as Error)?.message
                  ?? "فشل بدء التنزيل";
                setCommandError(msg);
              },
            }
          );
        },
        onError: (err: unknown) => {
          const msg = (err as { data?: { error?: string } })?.data?.error
            ?? (err as Error)?.message
            ?? "فشل تحليل الأمر";
          setCommandError(msg);
        },
      }
    );
  };

  const handleCommandKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleCommandSubmit();
    }
  };

  const handleUseModel = (model: string) => {
    setSelectedModel(model);
    qc.invalidateQueries({ queryKey: getListOllamaModelsQueryKey() });
  };

  function renderBubble(text: string) {
    const thinkMatch = text.match(/<\|channel>thought\n([\s\S]*?)<channel\|>/);
    let thinkContent = "";
    let mainContent = text;
    if (thinkMatch) {
      thinkContent = thinkMatch[1];
      mainContent = text.replace(/<\|channel>thought\n[\s\S]*?<channel\|>/, "").trim();
    }
    return { thinkContent, mainContent };
  }

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        overflow: "hidden",
        background: "var(--bg)",
        color: "var(--oc-text)",
        fontFamily: "'IBM Plex Sans Arabic', sans-serif",
        direction: "rtl",
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: "260px",
          minWidth: "260px",
          background: "var(--surface)",
          borderLeft: "1px solid var(--glass-border)",
          display: "flex",
          flexDirection: "column",
          padding: "20px 16px",
          gap: "16px",
          overflowY: "auto",
        }}
      >
        {/* Logo */}
        <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 4px" }}>
          <div
            style={{
              width: 36, height: 36,
              background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))",
              borderRadius: 10,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 18,
            }}
          >
            🦙
          </div>
          <span
            style={{
              fontSize: 17, fontWeight: 600,
              background: "linear-gradient(135deg, #fff 0%, #a0aacc 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
              letterSpacing: "-0.3px",
            }}
          >
            Ollama Chat
          </span>
        </div>

        {/* Status */}
        <div
          style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "8px 12px",
            background: "var(--glass)",
            border: "1px solid var(--glass-border)",
            borderRadius: 8,
            fontSize: 12, color: "var(--oc-text-muted)",
          }}
        >
          <div
            style={{
              width: 7, height: 7, borderRadius: "50%", flexShrink: 0,
              background: ollamaOnline ? "var(--success)" : "var(--danger)",
              boxShadow: ollamaOnline ? "0 0 6px var(--success)" : "none",
            }}
          />
          <span>{statusQuery.isPending ? "يتصل بـ Ollama..." : statusMessage}</span>
        </div>

        {/* Model selector */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 500, color: "var(--oc-text-muted)", textTransform: "uppercase", letterSpacing: "1.2px", padding: "0 4px", marginBottom: 8 }}>
            النموذج
          </div>
          <div style={{ position: "relative" }}>
            <select
              data-testid="select-model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              style={{
                width: "100%",
                background: "var(--glass)",
                border: "1px solid var(--glass-border)",
                color: "var(--oc-text)",
                padding: "10px 14px",
                borderRadius: 10,
                fontFamily: "'IBM Plex Sans Arabic', sans-serif",
                fontSize: 13,
                cursor: "pointer",
                outline: "none",
                appearance: "none",
              }}
            >
              {models.length === 0 ? (
                <option>لا توجد نماذج</option>
              ) : (
                models.map((m) => (
                  <option key={m.name} value={m.name} style={{ background: "#1a1d26" }}>
                    {m.name}
                  </option>
                ))
              )}
            </select>
            <span
              style={{
                position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
                color: "var(--oc-text-muted)", pointerEvents: "none", fontSize: 12,
              }}
            >▾</span>
          </div>
        </div>

        {/* Settings */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 500, color: "var(--oc-text-muted)", textTransform: "uppercase", letterSpacing: "1.2px", padding: "0 4px", marginBottom: 10 }}>
            إعدادات
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}>
              <span style={{ fontSize: 13, color: "var(--oc-text-muted)" }}>وضع التفكير</span>
              <div
                data-testid="toggle-thinking"
                onClick={() => setThinkingEnabled((v) => !v)}
                style={{
                  width: 36, height: 20, borderRadius: 10, cursor: "pointer", position: "relative",
                  background: thinkingEnabled ? "var(--oc-accent)" : "var(--glass)",
                  border: `1px solid ${thinkingEnabled ? "var(--oc-accent)" : "var(--glass-border)"}`,
                  transition: "background 0.2s",
                }}
              >
                <div
                  style={{
                    position: "absolute", width: 14, height: 14, borderRadius: "50%",
                    background: "#fff", top: 2,
                    right: thinkingEnabled ? "auto" : 2,
                    left: thinkingEnabled ? 2 : "auto",
                    transition: "left 0.2s, right 0.2s",
                  }}
                />
              </div>
            </label>
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}>
              <span style={{ fontSize: 13, color: "var(--oc-text-muted)" }}>دعم الصور</span>
              <div
                data-testid="toggle-vision"
                onClick={() => setVisionEnabled((v) => !v)}
                style={{
                  width: 36, height: 20, borderRadius: 10, cursor: "pointer", position: "relative",
                  background: visionEnabled ? "var(--oc-accent)" : "var(--glass)",
                  border: `1px solid ${visionEnabled ? "var(--oc-accent)" : "var(--glass-border)"}`,
                  transition: "background 0.2s",
                }}
              >
                <div
                  style={{
                    position: "absolute", width: 14, height: 14, borderRadius: "50%",
                    background: "#fff", top: 2,
                    right: visionEnabled ? "auto" : 2,
                    left: visionEnabled ? 2 : "auto",
                    transition: "left 0.2s, right 0.2s",
                  }}
                />
              </div>
            </label>
          </div>
        </div>

        {/* Download Section */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 500, color: "var(--oc-text-muted)", textTransform: "uppercase", letterSpacing: "1.2px", padding: "0 4px", marginBottom: 8 }}>
            تنزيل نموذج
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              data-testid="input-command"
              type="text"
              value={commandInput}
              onChange={(e) => { setCommandInput(e.target.value); setCommandError(""); }}
              onKeyDown={handleCommandKey}
              placeholder="ollama run gemma4:26b"
              dir="ltr"
              style={{
                flex: 1,
                background: "var(--glass)",
                border: `1px solid ${commandError ? "rgba(248,113,113,0.5)" : "var(--glass-border)"}`,
                color: "var(--oc-text)",
                padding: "8px 10px",
                borderRadius: 8,
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                outline: "none",
                direction: "ltr",
                textAlign: "left",
              }}
            />
            <button
              data-testid="button-start-download"
              onClick={handleCommandSubmit}
              disabled={parseMut.isPending || startMut.isPending || !commandInput.trim()}
              style={{
                background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))",
                border: "none",
                color: "#fff",
                padding: "8px 10px",
                borderRadius: 8,
                cursor: "pointer",
                fontSize: 13,
                flexShrink: 0,
                opacity: (parseMut.isPending || startMut.isPending || !commandInput.trim()) ? 0.5 : 1,
              }}
            >
              ↓
            </button>
          </div>
          {commandError && (
            <p style={{ fontSize: 11, color: "var(--danger)", marginTop: 4, lineHeight: 1.5 }}>
              {commandError}
            </p>
          )}
        </div>

        {/* Download cards */}
        {downloads.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 500, color: "var(--oc-text-muted)", textTransform: "uppercase", letterSpacing: "1.2px", padding: "0 4px" }}>
              التنزيلات ({downloads.length})
            </div>
            {downloads.map((dl) => (
              <DownloadCard
                key={dl.sessionId}
                session={dl}
                onUseModel={handleUseModel}
              />
            ))}
          </div>
        )}

        {/* New Chat button */}
        <button
          data-testid="button-new-chat"
          onClick={handleNewChat}
          style={{
            marginTop: "auto",
            background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))",
            border: "none",
            color: "#fff",
            padding: "11px 16px",
            borderRadius: 10,
            fontFamily: "'IBM Plex Sans Arabic', sans-serif",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          ＋ محادثة جديدة
        </button>
      </div>

      {/* Main area */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Header */}
        <div
          style={{
            padding: "16px 24px",
            borderBottom: "1px solid var(--glass-border)",
            display: "flex", alignItems: "center", justifyContent: "space-between",
            background: "rgba(10,11,15,0.8)",
            backdropFilter: "blur(12px)",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 500, color: "var(--oc-text)" }}>المحادثة</div>
          <div
            style={{
              fontSize: 13, color: "var(--oc-text-muted)",
              fontFamily: "'JetBrains Mono', monospace",
              background: "var(--glass)",
              padding: "4px 10px",
              borderRadius: 6,
              border: "1px solid var(--glass-border)",
            }}
          >
            {selectedModel || "—"}
          </div>
        </div>

        {/* Messages */}
        <div
          style={{
            flex: 1, overflowY: "auto",
            padding: "24px",
            display: "flex", flexDirection: "column", gap: 16,
          }}
        >
          {messages.length === 0 && !streamingContent && (
            <div
              style={{
                flex: 1, display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                gap: 16, textAlign: "center", padding: 40,
                animation: "fadeIn 0.6s 0.2s forwards",
                opacity: 0,
              }}
            >
              <div
                style={{
                  width: 64, height: 64,
                  background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))",
                  borderRadius: 20,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: 30,
                  boxShadow: "0 8px 32px rgba(108,143,255,0.3)",
                }}
              >
                ✨
              </div>
              <h2
                style={{
                  fontSize: 22, fontWeight: 600,
                  background: "linear-gradient(135deg, #fff 0%, #8899dd 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                ابدأ محادثتك
              </h2>
              <p style={{ fontSize: 14, color: "var(--oc-text-muted)", maxWidth: 340, lineHeight: 1.7 }}>
                اختر نموذجاً من القائمة وابدأ الكتابة. يمكنك إرفاق صورة إذا كان النموذج يدعم الرؤية.
              </p>
            </div>
          )}

          {messages.map((msg, idx) => {
            if (msg.role === "user") {
              return (
                <div key={idx} style={{ display: "flex", gap: 12, alignItems: "flex-start", flexDirection: "row-reverse", alignSelf: "flex-end", maxWidth: 820, width: "100%", animation: "slideUp 0.3s ease" }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))" }}>
                    👤
                  </div>
                  <div
                    style={{
                      padding: "12px 16px", borderRadius: 14, fontSize: 14, lineHeight: 1.75,
                      maxWidth: "calc(100% - 50px)",
                      background: "var(--user-bg)",
                      border: "1px solid rgba(108,143,255,0.2)",
                      borderTopLeftRadius: 4,
                    }}
                  >
                    {msg.imageBase64 && (
                      <img
                        src={`data:image/*;base64,${msg.imageBase64}`}
                        alt="صورة مرفقة"
                        style={{ maxWidth: 260, borderRadius: 10, marginBottom: 8, display: "block", border: "1px solid var(--glass-border)" }}
                      />
                    )}
                    <span dangerouslySetInnerHTML={{ __html: formatText(escapeHtml(msg.content)) }} />
                  </div>
                </div>
              );
            } else {
              const { thinkContent, mainContent } = renderBubble(msg.content);
              return (
                <div key={idx} style={{ display: "flex", gap: 12, alignItems: "flex-start", alignSelf: "flex-start", maxWidth: 820, width: "100%", animation: "slideUp 0.3s ease" }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, background: "var(--glass)", border: "1px solid var(--glass-border)" }}>
                    🤖
                  </div>
                  <div
                    style={{
                      padding: "12px 16px", borderRadius: 14, fontSize: 14, lineHeight: 1.75,
                      maxWidth: "calc(100% - 50px)",
                      background: "var(--ai-bg)",
                      border: "1px solid var(--glass-border)",
                      borderTopRightRadius: 4,
                    }}
                  >
                    {thinkContent && (
                      <div style={{ background: "var(--thinking)", border: "1px solid rgba(167,139,250,0.15)", borderRadius: 8, padding: "10px 14px", marginBottom: 10, fontSize: 12, color: "#a78bfa", lineHeight: 1.6 }}>
                        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: "#a78bfa", marginBottom: 6, opacity: 0.7 }}>
                          💭 جارٍ التفكير...
                        </div>
                        {thinkContent}
                      </div>
                    )}
                    <span dangerouslySetInnerHTML={{ __html: formatText(mainContent) }} />
                  </div>
                </div>
              );
            }
          })}

          {/* Streaming AI response */}
          {streamingContent && (
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", alignSelf: "flex-start", maxWidth: 820, width: "100%", animation: "slideUp 0.3s ease" }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, background: "var(--glass)", border: "1px solid var(--glass-border)" }}>
                🤖
              </div>
              <div
                style={{
                  padding: "12px 16px", borderRadius: 14, fontSize: 14, lineHeight: 1.75,
                  maxWidth: "calc(100% - 50px)",
                  background: "var(--ai-bg)",
                  border: "1px solid var(--glass-border)",
                  borderTopRightRadius: 4,
                }}
              >
                {(() => {
                  const { thinkContent, mainContent } = renderBubble(streamingContent);
                  return (
                    <>
                      {thinkContent && (
                        <div style={{ background: "var(--thinking)", border: "1px solid rgba(167,139,250,0.15)", borderRadius: 8, padding: "10px 14px", marginBottom: 10, fontSize: 12, color: "#a78bfa", lineHeight: 1.6 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase", color: "#a78bfa", marginBottom: 6, opacity: 0.7 }}>💭 جارٍ التفكير...</div>
                          {thinkContent}
                        </div>
                      )}
                      {mainContent ? (
                        <span dangerouslySetInnerHTML={{ __html: formatText(mainContent) }} />
                      ) : (
                        <LoadingDots />
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Loading dots when generating but no content yet */}
          {generating && !streamingContent && (
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", alignSelf: "flex-start", maxWidth: 820, width: "100%", animation: "slideUp 0.3s ease" }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, background: "var(--glass)", border: "1px solid var(--glass-border)" }}>🤖</div>
              <div style={{ padding: "12px 16px", borderRadius: 14, background: "var(--ai-bg)", border: "1px solid var(--glass-border)", borderTopRightRadius: 4 }}>
                <LoadingDots />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input area */}
        <div
          style={{
            padding: "16px 24px 20px",
            background: "rgba(10,11,15,0.9)",
            backdropFilter: "blur(12px)",
            borderTop: "1px solid var(--glass-border)",
          }}
        >
          {imagePreviewSrc && (
            <div
              style={{
                display: "flex", alignItems: "center", gap: 10,
                marginBottom: 10, padding: "10px 12px",
                background: "var(--glass)", border: "1px solid var(--glass-border)",
                borderRadius: 10,
              }}
            >
              <img src={imagePreviewSrc} alt="preview" style={{ height: 52, borderRadius: 6, objectFit: "cover" }} />
              <span style={{ fontSize: 12, color: "var(--oc-text-muted)", flex: 1 }}>{imageName}</span>
              <button
                onClick={handleRemoveImage}
                style={{ background: "none", border: "none", color: "var(--oc-text-muted)", cursor: "pointer", fontSize: 16, padding: 4 }}
              >
                ✕
              </button>
            </div>
          )}
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <label
              style={{
                width: 42, height: 42, background: "var(--glass)", border: "1px solid var(--glass-border)",
                borderRadius: 10, color: "var(--oc-text-muted)", cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0,
              }}
              title="إرفاق صورة"
            >
              📎
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={handleImageSelect}
              />
            </label>
            <textarea
              data-testid="input-message"
              ref={textareaRef}
              value={inputValue}
              onChange={(e) => { setInputValue(e.target.value); autoResizeTextarea(); }}
              onKeyDown={handleKeyDown}
              placeholder="اكتب رسالتك..."
              rows={1}
              style={{
                flex: 1,
                background: "var(--glass)",
                border: "1px solid var(--glass-border)",
                color: "var(--oc-text)",
                padding: "12px 16px",
                borderRadius: 12,
                fontFamily: "'IBM Plex Sans Arabic', sans-serif",
                fontSize: 14,
                lineHeight: 1.5,
                resize: "none",
                outline: "none",
                minHeight: 48,
                maxHeight: 160,
                direction: "auto",
              }}
            />
            <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
              {!generating ? (
                <button
                  data-testid="button-send-message"
                  onClick={handleSend}
                  disabled={!inputValue.trim() && !imageBase64}
                  style={{
                    width: 42, height: 42,
                    background: "linear-gradient(135deg, var(--oc-accent), var(--oc-accent2))",
                    border: "none", borderRadius: 10, color: "#fff", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0,
                    opacity: (!inputValue.trim() && !imageBase64) ? 0.4 : 1,
                  }}
                >
                  ➤
                </button>
              ) : (
                <button
                  data-testid="button-stop-generation"
                  onClick={handleStopGeneration}
                  style={{
                    width: 42, height: 42,
                    background: "rgba(248,113,113,0.15)",
                    border: "1px solid rgba(248,113,113,0.3)",
                    borderRadius: 10, color: "var(--danger)", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0,
                  }}
                >
                  ⏹
                </button>
              )}
            </div>
          </div>
          <div style={{ fontSize: 11, color: "var(--oc-text-muted)", textAlign: "center", marginTop: 10 }}>
            Enter للإرسال · Shift+Enter لسطر جديد
          </div>
        </div>
      </div>

      {/* Inline styles for code blocks */}
      <style>{`
        .code-block {
          display: block;
          background: rgba(0,0,0,0.4);
          border: 1px solid var(--glass-border);
          border-radius: 8px;
          padding: 12px;
          overflow-x: auto;
          margin: 8px 0;
          font-family: 'JetBrains Mono', monospace;
          font-size: 12px;
          line-height: 1.6;
          direction: ltr;
          text-align: left;
          white-space: pre;
        }
        pre { margin: 0; background: transparent; }
        .inline-code {
          font-family: 'JetBrains Mono', monospace;
          font-size: 12px;
          background: rgba(255,255,255,0.07);
          padding: 1px 5px;
          border-radius: 4px;
        }
        @keyframes bounce-dot {
          0%, 80%, 100% { transform: translateY(0); }
          40% { transform: translateY(-6px); }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
