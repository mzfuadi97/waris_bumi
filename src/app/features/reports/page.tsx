"use client";

export default function ReportsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Laporan
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rekap bulanan dan tahunan pengeluaran serta pemasukan sewa.
        </p>
      </div>
      <div className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
        Fitur laporan belum terhubung ke data.
      </div>
    </div>
  );
}
