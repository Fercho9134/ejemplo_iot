"use client";

import { useState, useEffect, useCallback } from "react";
import { Database, Download, RefreshCw, Search } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Brush,
} from "recharts";
import { fetchHistory, type Reading } from "@/lib/api";

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("es", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function HistoryPanel() {
  const [readings, setReadings] = useState<Reading[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(100);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: { limit?: number; from?: string; to?: string } = { limit };
      if (dateFrom) params.from = new Date(dateFrom).toISOString();
      if (dateTo) params.to = new Date(dateTo).toISOString();
      const data = await fetchHistory(params);
      setReadings(data.reverse());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar datos");
    } finally {
      setLoading(false);
    }
  }, [limit, dateFrom, dateTo]);

  useEffect(() => {
    load();
  }, [load]);

  const chartData = readings.map((r) => ({
    time: formatDate(r.received_at),
    smoke: r.smoke,
    led: r.led,
  }));

  const avgSmoke = readings.length
    ? Math.round(readings.reduce((s, r) => s + r.smoke, 0) / readings.length)
    : 0;
  const maxSmoke = readings.length
    ? Math.max(...readings.map((r) => r.smoke))
    : 0;
  const minSmoke = readings.length
    ? Math.min(...readings.map((r) => r.smoke))
    : 0;

  function exportCsv() {
    const header = "timestamp,smoke,led\n";
    const rows = readings
      .map((r) => `${r.received_at},${r.smoke},${r.led}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iot-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section>
      <div className="flex items-center gap-2 mb-4">
        <Database className="w-4 h-4 text-zinc-500" />
        <h2 className="text-base font-semibold text-zinc-100">Históricos</h2>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] text-zinc-500 uppercase tracking-wider">
              Desde
            </label>
            <input
              type="datetime-local"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-zinc-200 focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] text-zinc-500 uppercase tracking-wider">
              Hasta
            </label>
            <input
              type="datetime-local"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-zinc-200 focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] text-zinc-500 uppercase tracking-wider">
              Límite
            </label>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm text-zinc-200 focus:outline-none focus:border-emerald-500/50"
            >
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={250}>250</option>
              <option value={500}>500</option>
            </select>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            Consultar
          </button>
          <button
            onClick={exportCsv}
            disabled={readings.length === 0}
            className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium bg-zinc-800 border border-zinc-700 text-zinc-300 hover:bg-zinc-700 transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      {/* Stats */}
      {readings.length > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[
            { label: "Promedio", value: avgSmoke },
            { label: "Máximo", value: maxSmoke },
            { label: "Mínimo", value: minSmoke },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-center"
            >
              <span className="text-[11px] text-zinc-500 uppercase tracking-wider">
                {stat.label}
              </span>
              <p className="text-xl font-bold text-zinc-100 tabular-nums mt-1">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4 mb-4 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Chart */}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
            Nivel de humo — Histórico
          </h3>
          <span className="text-xs text-zinc-600">
            {readings.length} registros
          </span>
        </div>
        <div className="h-72">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
                <XAxis
                  dataKey="time"
                  tick={{ fill: "#71717a", fontSize: 10 }}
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
                />
                <Line
                  type="monotone"
                  dataKey="smoke"
                  stroke="#06b6d4"
                  strokeWidth={1.5}
                  dot={false}
                  name="Humo"
                />
                <Brush
                  dataKey="time"
                  height={24}
                  stroke="#3f3f46"
                  fill="#18181b"
                  tickFormatter={() => ""}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-zinc-600">
              {loading ? "Cargando…" : "Sin datos para el rango seleccionado"}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      {readings.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 mt-4 overflow-hidden">
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-zinc-900 border-b border-zinc-800">
                <tr>
                  <th className="text-left text-[11px] text-zinc-500 uppercase tracking-wider px-4 py-2">
                    Timestamp
                  </th>
                  <th className="text-right text-[11px] text-zinc-500 uppercase tracking-wider px-4 py-2">
                    Humo
                  </th>
                  <th className="text-right text-[11px] text-zinc-500 uppercase tracking-wider px-4 py-2">
                    LED
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...readings].reverse().slice(0, 50).map((r, i) => (
                  <tr
                    key={r._id || i}
                    className="border-b border-zinc-800/50 hover:bg-zinc-800/30"
                  >
                    <td className="px-4 py-2 text-zinc-300 tabular-nums">
                      {formatDate(r.received_at)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-zinc-200 font-medium">
                      {r.smoke}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${
                          r.led === 1
                            ? "bg-amber-500/10 text-amber-400"
                            : "bg-zinc-800 text-zinc-500"
                        }`}
                      >
                        {r.led === 1 ? "ON" : "OFF"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}