"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import mqtt, { type MqttClient } from "mqtt";

export interface SensorData {
  smoke: number;
  led: number;
  timestamp: Date;
}

interface UseMqttOptions {
  url: string;
  topic: string;
}

export function useMqtt({ url, topic }: UseMqttOptions) {
  const [connected, setConnected] = useState(false);
  const [latest, setLatest] = useState<SensorData | null>(null);
  const [history, setHistory] = useState<SensorData[]>([]);
  const clientRef = useRef<MqttClient | null>(null);

  const MAX_POINTS = 60;

  useEffect(() => {
    const client = mqtt.connect(url, {
      clientId: `dashboard-${Math.random().toString(36).slice(2, 8)}`,
      reconnectPeriod: 5000,
    });

    clientRef.current = client;

    client.on("connect", () => {
      setConnected(true);
      client.subscribe(topic);
    });

    client.on("close", () => setConnected(false));

    client.on("message", (_topic, payload) => {
      try {
        const data = JSON.parse(payload.toString());
        if (typeof data.smoke !== "number" || typeof data.led !== "number") return;

        const point: SensorData = {
          smoke: data.smoke,
          led: data.led,
          timestamp: new Date(),
        };

        setLatest(point);
        setHistory((prev) => {
          const next = [...prev, point];
          return next.length > MAX_POINTS ? next.slice(-MAX_POINTS) : next;
        });
      } catch {
        // ignore bad payloads
      }
    });

    return () => {
      client.end();
    };
  }, [url, topic]);

  const clearHistory = useCallback(() => setHistory([]), []);

  return { connected, latest, history, clearHistory };
}   