"use client";

import { Header } from "@/components/header";
import { LiveMonitor } from "@/components/live-monitor";
import { HistoryPanel } from "@/components/history-panel";
import { useMqtt } from "@/lib/mqtt";

const MQTT_URL = process.env.NEXT_PUBLIC_MQTT_WS_URL || "ws://localhost:9001/mqtt";
const MQTT_TOPIC = process.env.NEXT_PUBLIC_MQTT_TOPIC_SENSORS || "iot/demo/sensores";

export default function Dashboard() {
  const { connected, latest, history } = useMqtt({
    url: MQTT_URL,
    topic: MQTT_TOPIC,
  });

  return (
    <div className="min-h-screen bg-zinc-950">
      <Header mqttConnected={connected} ledState={latest?.led ?? null} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-8">
        <LiveMonitor latest={latest} history={history} />

        <div className="border-t border-zinc-800/50" />

        <HistoryPanel />
      </main>

      <footer className="border-t border-zinc-800/50 py-4 mt-8">
        <p className="text-center text-xs text-zinc-600">
          IoT Demo — Arduino + Raspberry Pi + MQTT + MongoDB
        </p>
      </footer>
    </div>
  );
}