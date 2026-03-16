"use client";

import { useState } from "react";
import { Activity, Power, Wifi, WifiOff, Loader2 } from "lucide-react";
import { sendLedCommand } from "@/lib/api";

interface HeaderProps {
  mqttConnected: boolean;
  ledState: number | null;
}

export function Header({ mqttConnected, ledState }: HeaderProps) {
  const [sending, setSending] = useState(false);

  async function toggleLed() {
    if (ledState === null || sending) return;
    const next = ledState === 1 ? 0 : 1;
    setSending(true);
    try {
      await sendLedCommand(next as 0 | 1);
    } catch (e) {
      console.error("LED command failed:", e);
    } finally {
      setSending(false);
    }
  }

  return (
    <header className="border-b border-zinc-800 bg-zinc-950/80 backdrop-blur-sm sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
            <Activity className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-zinc-100 tracking-tight">
              IoT Dashboard
            </h1>
            <p className="text-[11px] text-zinc-500 leading-none mt-0.5">
              Monitoreo en tiempo real
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {/* MQTT status */}
          <div className="flex items-center gap-2">
            {mqttConnected ? (
              <Wifi className="w-4 h-4 text-emerald-400" />
            ) : (
              <WifiOff className="w-4 h-4 text-zinc-500" />
            )}
            <span
              className={`text-xs font-medium ${mqttConnected ? "text-emerald-400" : "text-zinc-500"}`}
            >
              {mqttConnected ? "Conectado" : "Desconectado"}
            </span>
          </div>

          {/* LED control */}
          <button
            onClick={toggleLed}
            disabled={sending || ledState === null}
            className={`
              flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium
              transition-all duration-200 border
              ${
                ledState === 1
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20"
                  : "bg-zinc-800/50 border-zinc-700 text-zinc-400 hover:bg-zinc-800"
              }
              disabled:opacity-50 disabled:cursor-not-allowed
            `}
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Power
                className={`w-4 h-4 ${ledState === 1 ? "text-amber-400" : "text-zinc-500"}`}
              />
            )}
            LED {ledState === 1 ? "ON" : "OFF"}
          </button>
        </div>
      </div>
    </header>
  );
}