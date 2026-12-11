export class FeedError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "FeedError";
    this.status = status;
  }
}

export async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "User-Agent": "JAYA-AI/1.0 (+prediction desk)",
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new FeedError(
        `Upstream responded ${res.status}${body ? `: ${body.slice(0, 160)}` : ""}`,
        res.status,
      );
    }
    return (await res.json()) as T;
  } catch (error) {
    if (error instanceof FeedError) throw error;
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new FeedError("Upstream request timed out after 12s");
    }
    throw new FeedError(
      error instanceof Error ? `Upstream unreachable: ${error.message}` : "Upstream unreachable",
    );
  } finally {
    clearTimeout(timer);
  }
}

export function ymd(date: string): string {
  return date;
}

export function seasonFor(date: string): number {
  const d = new Date(`${date}T12:00:00Z`);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  return month >= 7 ? year : year - 1;
}
