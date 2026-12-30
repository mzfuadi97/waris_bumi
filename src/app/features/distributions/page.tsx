"use client";

export default function DistributionsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Catatan Penyaluran
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Catatan penyaluran bagi hasil beserta penerima dan nominal.
        </p>
      </div>
      <div className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
        Fitur penyaluran belum terhubung ke data.
      </div>
    </div>
  );
}
