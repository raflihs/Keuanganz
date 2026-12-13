"use client";

import { useEffect, useState } from "react";
import { featureKeys, featureLabels, type FeaturePreferences } from "@/lib/feature-preferences";

export function FeatureSettings() {
  const [features, setFeatures] = useState<FeaturePreferences | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/features").then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Preferensi fitur tidak dapat dimuat.");
      if (active) setFeatures(data.features);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Preferensi fitur tidak dapat dimuat.");
    });
    return () => { active = false; };
  }, []);

  async function toggle(key: keyof FeaturePreferences, value: boolean) {
    if (!features) return;
    const previous = features[key];
    setFeatures({ ...features, [key]: value });
    setSaving(key); setError("");
    try {
      const response = await fetch("/api/features", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ features: { [key]: value } }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Preferensi fitur tidak dapat disimpan.");
      setFeatures(data.features);
      window.dispatchEvent(new CustomEvent("finora:features-changed", { detail: data.features }));
    } catch (reason) {
      setFeatures((current) => current ? { ...current, [key]: previous } : current);
      setError(reason instanceof Error ? reason.message : "Preferensi fitur tidak dapat disimpan.");
    } finally {
      setSaving("");
    }
  }

  return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
    <div><h2 className="font-medium">Fitur</h2><p className="mt-1 text-xs text-slate-500">Aktifkan hanya fitur yang ingin Anda gunakan. Preferensi ini berlaku untuk akun Anda.</p></div>
    {error && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-sm text-rose-300">{error}</p>}
    {!features ? <p className="mt-4 text-sm text-slate-500">Memuat fitur…</p> : <div className="mt-4 grid gap-2 sm:grid-cols-2">
      {featureKeys.map((key) => <label key={key} className="flex items-center justify-between gap-4 rounded-lg border border-white/[0.05] px-3.5 py-3 text-sm text-slate-300">
        <span>{featureLabels[key]}{saving === key && <span className="ml-2 text-[10px] text-slate-500">Menyimpan…</span>}</span>
        <input type="checkbox" checked={features[key]} disabled={Boolean(saving)} onChange={(event) => void toggle(key, event.target.checked)} className="size-4 accent-emerald-400"/>
      </label>)}
    </div>}
  </section>;
}
