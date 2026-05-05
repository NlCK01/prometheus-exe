import type { CampaignEvent } from "./api";
import { getApiBase } from "./api-base";

export type WebSocketLifecycle = {
  onOpen?: () => void;
  onClose?: () => void;
  onError?: () => void;
};

function campaignWebSocketUrl(campaignId: string): string {
  const base = getApiBase();
  if (base.startsWith("http")) {
    return base.replace(/^http/, "ws") + `/campaigns/${campaignId}/ws`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${base}/campaigns/${campaignId}/ws`;
}

export function connectWebSocket(
  campaignId: string,
  onEvent: (event: CampaignEvent) => void,
  lifecycle?: WebSocketLifecycle,
): WebSocket {
  const wsUrl = campaignWebSocketUrl(campaignId);
  const ws = new WebSocket(wsUrl);

  ws.onmessage = (msg) => {
    try {
      const event = JSON.parse(msg.data) as CampaignEvent;
      onEvent(event);
    } catch {
      // ignore parse errors
    }
  };

  ws.onopen = () => lifecycle?.onOpen?.();
  ws.onclose = () => lifecycle?.onClose?.();
  ws.onerror = () => lifecycle?.onError?.();

  return ws;
}
