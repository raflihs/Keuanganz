"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Smartphone, X } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

let installedSignal = false;
const installStateListeners = new Set<() => void>();

function signalInstalled() {
  installedSignal = true;
  for (const listener of installStateListeners) listener();
}

function getInstallState() {
  return installedSignal || window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
}

function subscribeToInstallState(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  installStateListeners.add(onChange);
  media.addEventListener("change", onChange);
  window.addEventListener("appinstalled", signalInstalled);
  return () => {
    installStateListeners.delete(onChange);
    media.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", signalInstalled);
  };
}

export function PwaInstallButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [installError, setInstallError] = useState("");
  const isInstalled = useSyncExternalStore(subscribeToInstallState, getInstallState, () => false);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
    };
  }, []);

  async function install() {
    setInstallError("");
    if (!installPrompt) {
      setIsIos(/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1));
      setHelpOpen(true);
      return;
    }
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") signalInstalled();
    } catch (reason) {
      setInstallPrompt(null);
      setInstallError(reason instanceof Error ? reason.message : "Prompt pemasangan tidak dapat dibuka.");
      setHelpOpen(true);
    }
  }

  if (isInstalled) return null;

  return (
    <>
      <button type="button" onClick={() => void install()} aria-label="Pasang Finora di ponsel"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-400/20 px-3 py-2 text-xs text-emerald-200 hover:bg-emerald-400/5">
        <Smartphone size={16}/><span className="hidden sm:inline">Pasang aplikasi</span>
      </button>
      {installError && <p role="status" className="sr-only">{installError}</p>}
      {helpOpen && <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 p-4" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setHelpOpen(false);
      }}>
        <section role="dialog" aria-modal="true" aria-labelledby="pwa-install-title"
          className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[#0c1117] p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-4">
            <div><h2 id="pwa-install-title" className="font-semibold text-slate-100">Pasang Finora</h2>
              <p className="mt-1 text-sm text-slate-400">Tambahkan Finora ke layar utama agar terasa seperti aplikasi.</p></div>
            <button type="button" aria-label="Tutup petunjuk" onClick={() => setHelpOpen(false)} className="rounded-lg p-1 text-slate-500 hover:bg-white/5"><X size={18}/></button>
          </div>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-300">
            {isIos
              ? <><li>Ketuk tombol <b>Bagikan</b> di Safari.</li><li>Pilih <b>Tambahkan ke Layar Utama</b>, lalu konfirmasi.</li></>
              : <><li>Buka menu browser (⋮ atau ⋯).</li><li>Pilih <b>Install app</b> atau <b>Tambahkan ke layar utama</b>.</li></>}
          </ol>
          {installError && <p role="alert" className="mt-3 text-xs text-rose-300">Pemasangan otomatis tidak tersedia. Gunakan menu browser sebagai gantinya.</p>}
          <p className="mt-4 text-xs text-slate-500">Aplikasi membutuhkan koneksi internet. Data keuangan tetap tersimpan dan dilindungi di akun Finora.</p>
        </section>
      </div>}
    </>
  );
}
