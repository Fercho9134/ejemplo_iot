"use client";

import { Wind, Lightbulb, Clock } from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import type { SensorData } from "@/lib/mqtt";

interface LiveMonitorProps {
  latest: SensorData | null;
  history: SensorData[];
}

function getSmokeLevel(value: number): { label: string; color: string; bg: string } {
  if (value < 200) return { label: "Normal", color: "text-emerald-400", bg: "bg-emerald-500" };
  if (value < 400) return { label: "Moderado", color: "text-amber-400", bg: "bg-amber-500" };
  return { label: "Alto", color: "text-red-400", bg: "bg-red-500" };
}

export function LiveMonitor({ latest, history }: LiveMonitorProps) {
  const smoke = latest?.smoke ?? 0;
  const level = getSmokeLevel(smoke);

  const chartData = history.map((d, i) => ({
    idx: i,
    smoke: d.smoke,
    time: d.timestamp.toLocaleTimeString("es", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  }));

  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <h2 className="text-base font-semibold text-zinc-100">
          Monitoreo en vivo
        </h2>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        {/* Smoke value */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
              Sensor de humo
            </span>
            <Wind className="w-4 h-4 text-zinc-600" />
          </div>
          <div className="flex items-end gap-2">
            <span className="text-3xl font-bold text-zinc-100 tabular-nums tracking-tight">
              {latest ? smoke : "—"}
            </span>
            <span className="text-xs text-zinc-500 mb-1">/ 1023</span>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className={`w-1.5 h-1.5 rounded-full ${level.bg}`} />
            <span className={`text-xs font-medium ${level.color}`}>
              {latest ? level.label : "Sin datos"}
            </span>
          </div>
          {/* Mini progress bar */}
          <div className="mt-2 h-1 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className={`h-full ${level.bg} rounded-full transition-all duration-500`}
              style={{ width: `${(smoke / 1023) * 100}%` }}
            />
          </div>
        </div>

        {/* LED status */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
              Estado LED
            </span>
            <Lightbulb
              className={`w-4 h-4 ${latest?.led === 1 ? "text-amber-400" : "text-zinc-600"}`}
            />
          </div>
          <div className="flex items-center gap-3">
            <div
              className={`
                w-12 h-12 rounded-full flex items-center justify-center
                transition-all duration-500
                ${
                  latest?.led === 1
                    ? "bg-amber-500/20 shadow-[0_0_20px_rgba(245,158,11,0.2)]"
                    : "bg-zinc-800"
                }
              `}
            >
              <div
                className={`w-4 h-4 rounded-full transition-colors duration-500 ${
                  latest?.led === 1 ? "bg-amber-400" : "bg-zinc-600"
                }`}
              />
            </div>
            <span className="text-2xl font-bold text-zinc-100">
              {latest ? (latest.led === 1 ? "ON" : "OFF") : "—"}
            </span>
          </div>
        </div>

        {/* Last update */}
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
              Última lectura
            </span>
            <Clock className="w-4 h-4 text-zinc-600" />
          </div>
          <span className="text-lg font-semibold text-zinc-100 tabular-nums">
            {latest
              ? latest.timestamp.toLocaleTimeString("es", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : "—"}
          </span>
          <p className="text-xs text-zinc-500 mt-1">
            {history.length} puntos en buffer
          </p>
        </div>
      </div>

      {/* Real-time chart */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
        <h3 className="text-xs font-medium text-zinc-500 uppercase tracking-wider mb-4">
          Nivel de humo — Tiempo real
        </h3>
        <div className="h-64">
          {chartData.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="smokeGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
                <XAxis
                  dataKey="time"
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#27272a" }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  domain={[0, 1023]}
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#27272a" }}
                  width={40}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#18181b",
                    border: "1px solid #27272a",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                  labelStyle={{ color: "#a1a1aa" }}
                  itemStyle={{ color: "#10b981" }}
                />
                <Area
                  type="monotone"
                  dataKey="smoke"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#smokeGradient)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-zinc-600">
              Esperando datos del sensor…
            </div>
          )}
        </div>
      </div>
    </section>
  );
}