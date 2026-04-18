export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec: number | null | undefined): string {
  if (bytesPerSec == null || bytesPerSec <= 0) return "—";
  return `${formatBytes(bytesPerSec)}/ث`;
}

export function formatEta(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "غير متاح حاليًا";
  if (seconds < 60) return `${Math.round(seconds)} ث`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} د`;
  return `${(seconds / 3600).toFixed(1)} س`;
}

export function formatText(text: string): string {
  let result = text;
  result = result.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang: string, code: string) => {
    const escaped = escapeHtml(code.trim());
    return `<pre><code class="code-block">${escaped}</code></pre>`;
  });
  result = result.replace(/`([^`]+)`/g, (_, code: string) => {
    return `<code class="inline-code">${escapeHtml(code)}</code>`;
  });
  result = result.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  result = result.replace(/\n/g, "<br>");
  return result;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function statusLabel(status: string): string {
  switch (status) {
    case "pending": return "في الانتظار";
    case "downloading": return "جارٍ التنزيل";
    case "completed": return "اكتمل";
    case "failed": return "فشل";
    case "cancelled": return "ملغي";
    default: return status;
  }
}
