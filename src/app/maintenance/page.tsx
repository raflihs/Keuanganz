export default function MaintenancePage() {
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-[#090d12] px-5 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0c1117] p-7 text-center">
        <h1 className="text-xl font-semibold">Finora sedang dalam pemeliharaan</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">Coba kembali setelah pemeliharaan selesai. Administrator tetap dapat membuka halaman pengelolaan sistem.</p>
      </section>
    </main>
  );
}
