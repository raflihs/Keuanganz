"use client";

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatIDR } from "@/lib/finance";

type Point = { label: string; income: number; expense: number };

export function CashflowChart({ data }: { data: Point[] }) {
  if (!data.length) return <div className="grid h-[250px] place-items-center text-sm text-slate-500">Belum ada data untuk ditampilkan.</div>;
  return (
    <div className="h-[250px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="rgba(148,163,184,.1)" strokeDasharray="4 4" vertical={false}/>
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#82909e", fontSize: 11 }}/>
          <YAxis axisLine={false} tickLine={false} tick={{ fill: "#82909e", fontSize: 10 }} tickFormatter={(value: number) => value >= 1_000_000 ? `${(value / 1_000_000).toFixed(0)}jt` : `${Math.round(value / 1_000)}k`}/>
          <Tooltip contentStyle={{ background: "#111820", border: "1px solid rgba(148,163,184,.16)", borderRadius: 12, color: "#eef4f7" }} formatter={(value) => formatIDR(Number(value))}/>
          <Legend wrapperStyle={{ fontSize: 12, color: "#aab5bf" }}/>
          <Line type="monotone" dataKey="income" name="Pemasukan" stroke="#31d6a0" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }}/>
          <Line type="monotone" dataKey="expense" name="Pengeluaran" stroke="#fb7185" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }}/>
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
