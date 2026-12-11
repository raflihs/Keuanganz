import { Suspense } from "react";
import { TransactionManager } from "@/components/transaction-manager";
export default function TransactionsPage() { return <Suspense fallback={<p className="text-sm text-slate-400">Memuat transaksi…</p>}><TransactionManager/></Suspense>; }
