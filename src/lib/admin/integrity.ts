import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;
type FindingInput = {
  severity: "critical" | "warning" | "information";
  code: string;
  title: string;
  description: string;
  recommendation: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
};

export async function runDatabaseIntegrityScan(admin: AdminClient) {
  const findings: FindingInput[] = [];
  const [{ data: usersPage }, { data: transactions }, { data: accounts }, { data: categories },
    { data: schedules }, { data: paymentRecords }, { data: allocations }, { data: managedFunds }, { data: profiles }] =
    await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("transactions").select("id,user_id,type,amount,account_id,category_id,transfer_account_id,occurred_at,description,status,counts_toward_personal_totals").limit(5000),
      admin.from("accounts").select("id,user_id,initial_balance").limit(5000),
      admin.from("categories").select("id,user_id,type").limit(5000),
      admin.from("fund_payment_schedules").select("id,user_id,fund_id,allocation_id,installment_number,scheduled_amount,status").limit(5000),
      admin.from("fund_payment_records").select("id,user_id,fund_id,allocation_id,schedule_id,transaction_id,account_id,amount_actual").limit(5000),
      admin.from("fund_allocations").select("id,user_id,fund_id,total_amount,installment_amount,installment_count,status").limit(5000),
      admin.from("managed_funds").select("id,user_id,account_id,amount_received,status,counts_as_income,income_transaction_id").limit(5000),
      admin.from("profiles").select("user_id").limit(5000),
    ]);

  const users = new Set((usersPage?.users ?? []).map((user) => user.id));
  const accountIds = new Map((accounts ?? []).map((row) => [row.id, row]));
  const categoryIds = new Map((categories ?? []).map((row) => [row.id, row]));

  const orphanEntities = [
    ["profile", profiles ?? []],
    ["transaction", transactions ?? []],
    ["account", accounts ?? []],
    ["category", categories ?? []],
    ["managed_fund", managedFunds ?? []],
    ["fund_allocation", allocations ?? []],
    ["fund_schedule", schedules ?? []],
    ["fund_payment_record", paymentRecords ?? []],
  ] as const;
  for (const [entityType, rows] of orphanEntities) {
    const orphanCount = rows.filter((row) => !users.has(row.user_id)).length;
    if (orphanCount) findings.push({
      severity: "critical",
      code: "ORPHAN_USER_RELATION",
      title: `${entityType} memiliki relasi pengguna tidak valid`,
      description: `Ditemukan ${orphanCount} ${entityType} yang user_id-nya tidak ada pada Supabase Auth.`,
      recommendation: "Tinjau foreign key dan proses penghapusan akun; perbaiki atau hapus hanya setelah validasi support.",
      entityType,
      metadata: { orphan_count: orphanCount },
    });
  }

  type TransactionRow = NonNullable<typeof transactions>[number];
  const duplicateGroups = new Map<string, TransactionRow[]>();
  for (const transaction of transactions ?? []) {
    if (transaction.status !== "active") continue;
    const key = [transaction.user_id, transaction.type, transaction.amount, transaction.account_id, transaction.occurred_at, transaction.description].join("|");
    const group = duplicateGroups.get(key) ?? [];
    group.push(transaction);
    duplicateGroups.set(key, group);
  }
  for (const group of duplicateGroups.values()) {
    if (group.length > 1) {
      findings.push({
        severity: "warning",
        code: "DUPLICATE_TRANSACTION_CANDIDATE",
        title: "Kemungkinan transaksi duplikat",
        description: "Ditemukan transaksi aktif dengan pengguna, jenis, nominal, rekening, waktu, dan deskripsi yang sama.",
        recommendation: "Bandingkan idempotency key dan bukti transaksi sebelum menandai atau membatalkan satu entri.",
        entityType: "transaction",
        metadata: { candidate_count: group.length, transaction_ids: group.slice(0, 20).map((row) => row.id) },
      });
    }
  }

  let invalidAccountCount = 0;
  let invalidCategoryCount = 0;
  for (const transaction of transactions ?? []) {
    if (!accountIds.has(transaction.account_id) || accountIds.get(transaction.account_id)?.user_id !== transaction.user_id) invalidAccountCount++;
    if (transaction.category_id && (!categoryIds.has(transaction.category_id) || categoryIds.get(transaction.category_id)?.user_id !== transaction.user_id)) invalidCategoryCount++;
  }
  if (invalidAccountCount) findings.push({
    severity: "critical",
    code: "INVALID_TRANSACTION_ACCOUNT",
    title: "Transaksi memiliki rekening tidak valid",
    description: `Ditemukan ${invalidAccountCount} transaksi yang rekeningnya tidak ada atau milik pengguna lain.`,
    recommendation: "Validasi foreign key dan rekonsiliasi rekening sebelum perbaikan manual.",
    entityType: "transaction",
    metadata: { invalid_count: invalidAccountCount },
  });
  if (invalidCategoryCount) findings.push({
    severity: "warning",
    code: "INVALID_TRANSACTION_CATEGORY",
    title: "Transaksi memiliki kategori tidak valid",
    description: `Ditemukan ${invalidCategoryCount} transaksi dengan kategori tidak ada atau lintas pengguna.`,
    recommendation: "Cek integritas kategori dan gunakan kategori yang sesuai milik pengguna.",
    entityType: "transaction",
    metadata: { invalid_count: invalidCategoryCount },
  });

  const scheduleIds = new Set((schedules ?? []).map((row) => row.id));
  const recordScheduleIds = new Map<string, number>();
  for (const record of paymentRecords ?? []) {
    recordScheduleIds.set(record.schedule_id, (recordScheduleIds.get(record.schedule_id) ?? 0) + 1);
  }
  const duplicateScheduleRecords = [...recordScheduleIds.entries()].filter(([, count]) => count > 1);
  if (duplicateScheduleRecords.length) findings.push({
    severity: "critical",
    code: "DUPLICATE_FUND_PAYMENT_RECORD",
    title: "Pembayaran alokasi tercatat lebih dari satu kali",
    description: `Ditemukan ${duplicateScheduleRecords.length} jadwal dengan lebih dari satu payment record.`,
    recommendation: "Jangan menghapus otomatis. Bandingkan bukti dan jadwal, lalu lakukan koreksi manual melalui proses transaksi.",
    entityType: "fund_payment_record",
    metadata: { schedule_count: duplicateScheduleRecords.length, schedule_ids: duplicateScheduleRecords.slice(0, 20).map(([id]) => id) },
  });

  let mismatchCount = 0;
  for (const record of paymentRecords ?? []) {
    if (!scheduleIds.has(record.schedule_id)) {
      mismatchCount++;
      continue;
    }
    const schedule = schedules?.find((row) => row.id === record.schedule_id);
    if (schedule && Number(record.amount_actual) !== Number(schedule.scheduled_amount)) mismatchCount++;
  }
  if (mismatchCount) findings.push({
    severity: "warning",
    code: "FUND_PAYMENT_MISMATCH",
    title: "Nominal atau relasi pembayaran dana tidak konsisten",
    description: `Ditemukan ${mismatchCount} payment record yang relasinya atau nominalnya tidak cocok dengan jadwal.`,
    recommendation: "Verifikasi data alokasi, jadwal, bukti pembayaran, dan transaksi terkait sebelum koreksi.",
    entityType: "fund_payment_record",
    metadata: { mismatch_count: mismatchCount },
  });

  let allocationMismatchCount = 0;
  for (const allocation of allocations ?? []) {
    const expected = Number(allocation.installment_amount) * Number(allocation.installment_count);
    if (Math.abs(expected - Number(allocation.total_amount)) > 0.01) allocationMismatchCount++;
  }
  if (allocationMismatchCount) findings.push({
    severity: "warning",
    code: "ALLOCATION_TOTAL_MISMATCH",
    title: "Total alokasi tidak cocok dengan cicilan",
    description: `Ditemukan ${allocationMismatchCount} alokasi dengan total yang tidak sama dengan nominal cicilan dikali jumlah cicilan.`,
    recommendation: "Rekonsiliasi definisi alokasi dan jadwal pembayaran sebelum memperbarui data.",
    entityType: "fund_allocation",
    metadata: { mismatch_count: allocationMismatchCount },
  });

  let fundWalletMismatchCount = 0;
  for (const fund of managedFunds ?? []) {
    if (fund.counts_as_income && !fund.income_transaction_id) fundWalletMismatchCount++;
  }
  if (fundWalletMismatchCount) findings.push({
    severity: "information",
    code: "FUND_INCOME_LINK_NOT_SET",
    title: "Dana bertanda pendapatan tidak memiliki transaksi pendapatan",
    description: `Ditemukan ${fundWalletMismatchCount} dana yang dihitung sebagai pendapatan tetapi tautan transaksi pendapatan kosong.`,
    recommendation: "Periksa apakah dana memang harus dihitung sebagai pendapatan pribadi atau pertahankan sebagai dompet terkelola.",
    entityType: "managed_fund",
    metadata: { mismatch_count: fundWalletMismatchCount },
  });

  if (!findings.length) findings.push({
    severity: "information",
    code: "SCAN_CLEAN",
    title: "Tidak ditemukan masalah pada pemeriksaan utama",
    description: "Pemeriksaan relasi, duplikasi kandidat, dan konsistensi dana tidak menemukan temuan saat ini.",
    recommendation: "Pertahankan jadwal scan berkala dan rekonsiliasi setelah migrasi atau impor data.",
  });

  return findings;
}
