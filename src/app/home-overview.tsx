"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../supabase/config";
import { useIsAdmin } from "./lib/use-is-admin";

type Bill = {
  id: string;
  nominal: number;
  status: string;
  jatuh_tempo: string;
};

type Summary = {
  totalBills: number;
  unpaidBills: number;
  unpaidAmount: number;
  overdueBills: number;
  assetCount: number;
  activeRentals: number;
};

const emptySummary: Summary = {
  totalBills: 0,
  unpaidBills: 0,
  unpaidAmount: 0,
  overdueBills: 0,
  assetCount: 0,
  activeRentals: 0,
};

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function HomeOverview() {
  const { isAdmin, loading: roleLoading } = useIsAdmin();
  const [summary, setSummary] = useState<Summary>(emptySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (roleLoading) return;
    let active = true;

    const load = async () => {
      const today = new Date().toISOString().slice(0, 10);
      const billsRes = await supabase
        .from("bills")
        .select("id, nominal, status, jatuh_tempo");
      const assetsRes = isAdmin
        ? await supabase.from("assets").select("id")
        : { data: [] as { id: string }[], error: null };
      const rentalsRes = isAdmin
        ? await supabase.from("rentals").select("id").eq("status", "aktif")
        : { data: [] as { id: string }[], error: null };

      if (!active) return;

      const firstError =
        billsRes.error || assetsRes.error || rentalsRes.error;
      if (firstError) {
        setError(firstError.message);
        setLoading(false);
        return;
      }

      const bills = (billsRes.data ?? []) as Bill[];
      const unpaid = bills.filter((bill) => bill.status !== "lunas");
      const overdue = unpaid.filter((bill) => bill.jatuh_tempo < today);

      setSummary({
        totalBills: bills.length,
        unpaidBills: unpaid.length,
        unpaidAmount: unpaid.reduce((sum, bill) => sum + (bill.nominal ?? 0), 0),
        overdueBills: overdue.length,
        assetCount: assetsRes.data?.length ?? 0,
        activeRentals: rentalsRes.data?.length ?? 0,
      });
      setLoading(false);
    };

    load();
    return () => {
      active = false;
    };
  }, [isAdmin, roleLoading]);

  const cards = [
    {
      label: "Tagihan belum lunas",
      value: loading ? "…" : String(summary.unpaidBills),
      hint: loading
        ? "Memuat data"
        : `${summary.totalBills} tagihan tercatat`,
      href: "/bills",
    },
    {
      label: "Total belum dibayar",
      value: loading ? "…" : formatRupiah(summary.unpaidAmount),
      hint: loading ? "Memuat data" : `${summary.overdueBills} terlambat`,
      href: "/bills",
    },
    {
      label: "Aset tercatat",
      value: loading ? "�" : String(summary.assetCount),
      hint: "Waris Kai dan Waris Abah",
      href: "/assets",
      adminOnly: true,
    },
    {
      label: "Sewa aktif",
      value: loading ? "�" : String(summary.activeRentals),
      hint: "Kontrak berjalan",
      href: "/rentals",
      adminOnly: true,
    },
  ];

  const shortcuts = [
    {
      href: "/bills",
      title: "Kebutuhan Bulanan",
      description: "Catat tagihan rutin, jatuh tempo, dan status pembayaran.",
    },
    {
      href: "/receipts",
      title: "Struk",
      description: "Unggah bukti bayar dan periksa hasil baca struk.",
    },
    {
      href: "/assets",
      title: "Aset",
      description: "Data rumah, tanah, sertifikat, dan kondisi aset.",
      adminOnly: true,
    },
    {
      href: "/rentals",
      title: "Sewa",
      description: "Penyewa, periode kontrak, harga, dan pembayaran.",
      adminOnly: true,
    },
    {
      href: "/heirs",
      title: "Bagi Hasil",
      description: "Porsi ahli waris dan penyaluran hasil sewa.",
    },
    {
      href: "/reports",
      title: "Laporan",
      description: "Rekap bulanan dan tahunan pengeluaran serta pemasukan.",
    },
  ];

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Beranda
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ringkasan tagihan, aset, dan sewa dalam satu tempat.
        </p>
        {error && (
          <p className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Gagal memuat data: {error}
          </p>
        )}
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards
          .filter((card) => !card.adminOnly || isAdmin)
          .map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-xl border border-border bg-card p-5 text-card-foreground transition-colors hover:border-primary/50"
          >
            <p className="text-sm text-muted-foreground">{card.label}</p>
            <p className="mt-2 text-2xl font-semibold tracking-tight">
              {card.value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{card.hint}</p>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="text-base font-semibold text-foreground">Menu</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shortcuts
            .filter((item) => !item.adminOnly || isAdmin)
            .map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-xl border border-border bg-card p-5 text-card-foreground transition-colors hover:border-primary/50"
            >
              <p className="font-medium">{item.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {item.description}
              </p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
