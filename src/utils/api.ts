import type { WsEvent } from '../types';

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function connectRealtimeSocket(
  params: {
    role: 'customer' | 'owner' | 'kitchen';
    tableCode?: string;
    token?: string | null;
  },
  onEvent: (ev: WsEvent) => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  let closedByCaller = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closedByCaller) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const query = new URLSearchParams({ role: params.role });
    if (params.tableCode) query.set('table', params.tableCode);
    if (params.token) query.set('token', params.token);

    ws = new WebSocket(`${protocol}//${window.location.host}/ws?${query.toString()}`);

    ws.onopen = () => {
      onStatusChange?.(true);
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as WsEvent;
        onEvent(parsed);
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      onStatusChange?.(false);
      if (!closedByCaller) {
        reconnectTimer = window.setTimeout(connect, 2000);
      }
    };

    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    ws?.close();
  };
}
