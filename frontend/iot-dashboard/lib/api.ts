const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export interface Reading {
  _id: string;
  smoke: number;
  led: number;
  received_at: string;
  topic?: string;
}

export async function fetchHistory(params?: {
  limit?: number;
  from?: string;
  to?: string;
}): Promise<Reading[]> {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.from) query.set("from", params.from);
  if (params?.to) query.set("to", params.to);

  const url = `${API}/api/history${query.toString() ? `?${query}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export async function sendLedCommand(state: 0 | 1): Promise<{ message: string; requested_state: number }> {
  const res = await fetch(`${API}/api/led`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state }),
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export async function checkHealth(): Promise<{ status: string }> {
  const res = await fetch(`${API}/health`);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}