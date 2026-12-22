"use client";

import { useCallback, useRef, useState } from "react";

export class ApiFailure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public data: any,
  ) {
    super(message);
  }
  /** Network problems and server errors are worth retrying; validation and permission errors are not. */
  get retryable() {
    return this.status === 0 || this.status >= 500;
  }
}

export async function api<T = any>(
  url: string,
  opts: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? (opts.body !== undefined || opts.form ? "POST" : "GET"),
      headers: opts.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiFailure(0, "NETWORK", "Could not reach the server.", null);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiFailure(res.status, data?.code ?? "ERROR", data?.message ?? "Something went wrong.", data);
  return data as T;
}

/**
 * Runs a save. A failed save keeps the typed data; network/server failures can be retried
 * from the banner, other errors are shown inline.
 */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const last = useRef<(() => Promise<unknown>) | null>(null);

  const run = useCallback(async (fn: () => Promise<unknown>) => {
    last.current = fn;
    setPending(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof ApiFailure ? e : new ApiFailure(0, "ERROR", String(e), null));
      return false;
    } finally {
      setPending(false);
    }
  }, []);

  const retry = useCallback(() => {
    if (last.current) void run(last.current);
  }, [run]);

  return { pending, error, setError, run, retry };
}
