"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../../supabase/config";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { toast } from "../../components/ui/toast";
import { useIsAdmin } from "../../lib/use-is-admin";
import { TransferHistory } from "../distributions/transfer-history";

type Heir = {
  id: string;
  nama: string;
  hubungan: string;
  porsi_unit: number;
  porsi_kai: number;
  porsi_abah: number;
  bank: string | null;
  no_rekening: string | null;
  status_hidup: boolean;
};

type HeirForm = {
  nama: string;
  hubungan: string;
  porsi_unit: string;
  porsi_kai: string;
  porsi_abah: string;
  bank: string;
  no_rekening: string;
  status_hidup: boolean;
};

const emptyHeirForm: HeirForm = {
  nama: "",
  hubungan: "Anak laki-laki",
  porsi_unit: "2",
  porsi_kai: "",
  porsi_abah: "",
  bank: "",
  no_rekening: "",
  status_hidup: true,
};

const hubunganOptions = ["Istri", "Anak laki-laki", "Anak perempuan"];

type AssetRow = {
  id: string;
  nama: string;
  status_waris: string;
};

type Rental = {
  id: string;
  aset_id: string | null;
  penyewa: string;
  tanggal_mulai: string;
  tanggal_selesai: string | null;
  harga_bulan: number;
  harga_tahun: number | null;
  status: string;
};

const groups = ["Kai", "Abah"] as const;
type Group = (typeof groups)[number];

function sortHeirs(list: Heir[]) {
  const order = ["Istri", "Anak laki-laki", "Anak perempuan"];
  return [...list].sort((a, b) => {
    const ah = order.indexOf(a.hubungan);
    const bh = order.indexOf(b.hubungan);
    if (ah !== bh) return (ah === -1 ? 99 : ah) - (bh === -1 ? 99 : bh);
    return a.nama.localeCompare(b.nama, "id");
  });
}

function porsiFor(heir: Heir, group: Group) {
  return Number(group === "Kai" ? heir.porsi_kai : heir.porsi_abah) || 0;
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function contractMonths(start: string, end: string | null) {
  if (!end) return 1;
  const startDate = new Date(start);
  const endDate = new Date(end);
  const days = Math.ceil(
    (endDate.getTime() - startDate.getTime()) / 86400000,
  );
  if (!Number.isFinite(days) || days <= 0) return 1;
  return Math.max(1, Math.round(days / 30));
}

function contractTotal(rental: Rental) {
  const months = contractMonths(rental.tanggal_mulai, rental.tanggal_selesai);
  const monthly =
    rental.harga_bulan > 0
      ? rental.harga_bulan
      : Math.round((rental.harga_tahun ?? 0) / 12);
  return { months, total: monthly * months };
}

function describeError(error: { code?: string; message: string }) {
  if (error.code === "42501") {
    return "Akses ditolak. Pastikan akun yang login sudah ber-status admin di tabel profiles.";
  }
  if (/porsi_kai|porsi_abah|no_rekening|bank/i.test(error.message)) {
    return `${error.message}. Jalankan supabase/fix_heirs.sql di Supabase SQL Editor.`;
  }
  return error.message;
}

export default function HeirsPage() {
  const { isAdmin } = useIsAdmin();
  const [heirs, setHeirs] = useState<Heir[]>([]);
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<HeirForm>(emptyHeirForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shareView, setShareView] = useState<"aset" | "keluarga">("aset");

  const resetForm = () => {
    setForm(emptyHeirForm);
    setEditingId(null);
  };

  const startEdit = (heir: Heir) => {
    setEditingId(heir.id);
    setForm({
      nama: heir.nama,
      hubungan: heir.hubungan,
      porsi_unit: String(heir.porsi_unit ?? 0),
      porsi_kai: String(heir.porsi_kai ?? 0),
      porsi_abah: String(heir.porsi_abah ?? 0),
      bank: heir.bank ?? "",
      no_rekening: heir.no_rekening ?? "",
      status_hidup: heir.status_hidup,
    });
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const fetchHeirs = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("heirs")
      .select("*")
      .order("nama");
    if (fetchError) {
      setError(describeError(fetchError));
    } else {
      setHeirs((data ?? []) as Heir[]);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingId) return;
    if (!form.nama.trim()) {
      const message = "Nama ahli waris wajib diisi.";
      setError(message);
      toast.error(message);
      return;
    }

    const porsiKai = Number(form.porsi_kai);
    const porsiAbah = Number(form.porsi_abah);
    if (
      !Number.isFinite(porsiKai) ||
      porsiKai < 0 ||
      !Number.isFinite(porsiAbah) ||
      porsiAbah < 0
    ) {
      const message = "Porsi Kai dan Abah harus berupa angka 0 atau lebih.";
      setError(message);
      toast.error(message);
      return;
    }

    const payload = {
      nama: form.nama.trim(),
      hubungan: form.hubungan,
      porsi_unit: Math.max(0, Math.round(Number(form.porsi_unit) || 0)),
      porsi_kai: porsiKai,
      porsi_abah: porsiAbah,
      bank: form.bank.trim() || null,
      no_rekening: form.no_rekening.trim() || null,
      status_hidup: form.status_hidup,
    };

    setSaving(true);
    const { error: saveError } = await supabase
      .from("heirs")
      .update(payload)
      .eq("id", editingId);
    setSaving(false);

    if (saveError) {
      const message = describeError(saveError);
      setError(message);
      toast.error(`Gagal menyimpan ahli waris: ${message}`);
      return;
    }

    setError(null);
    resetForm();
    toast.success("Data ahli waris berhasil diperbarui.");
    await fetchHeirs();
  };

  const hubunganChoices = hubunganOptions.includes(form.hubungan)
    ? hubunganOptions
    : [form.hubungan, ...hubunganOptions];

  useEffect(() => {
    let active = true;

    const load = async () => {
      const [heirsRes, assetsRes, rentalsRes] = await Promise.all([
        supabase.from("heirs").select("*").order("nama"),
        supabase.from("assets").select("id, nama, status_waris").order("nama"),
        supabase
          .from("rentals")
          .select("*")
          .eq("status", "aktif")
          .order("created_at", { ascending: false }),
      ]);

      if (!active) return;

      const firstError = heirsRes.error || assetsRes.error || rentalsRes.error;
      if (firstError) setError(describeError(firstError));
      setHeirs((heirsRes.data ?? []) as Heir[]);
      setAssets((assetsRes.data ?? []) as AssetRow[]);
      setRentals((rentalsRes.data ?? []) as Rental[]);
      setLoading(false);
    };

    load();
    return () => {
      active = false;
    };
  }, []);

  const assetOf = (id: string | null) =>
    assets.find((asset) => asset.id === id) ?? null;

  const activeHeirsOf = (group: Group) =>
    heirs.filter((heir) => heir.status_hidup && porsiFor(heir, group) > 0);

  const rentalShares = (rental: Rental) => {
    const asset = assetOf(rental.aset_id);
    const status = asset?.status_waris;
    const group: Group | null =
      status === "Kai" || status === "Abah" ? status : null;
    const list = group ? activeHeirsOf(group) : [];
    const totalPorsi = group
      ? list.reduce((sum, heir) => sum + porsiFor(heir, group), 0)
      : 0;
    const { months, total } = contractTotal(rental);

    let allocated = 0;
    const shares =
      group && totalPorsi > 0
        ? list.map((heir, index) => {
            const isLast = index === list.length - 1;
            const share = isLast
              ? total - allocated
              : Math.round((total * porsiFor(heir, group)) / totalPorsi);
            allocated += share;
            return { heir, share };
          })
        : [];

    return { asset, group, list, totalPorsi, months, total, shares };
  };

  const familySummaries = (() => {
    const heirTotalsByGroup: Record<Group, Map<string, number>> = {
      Kai: new Map(),
      Abah: new Map(),
    };
    for (const rental of rentals) {
      const { group, shares } = rentalShares(rental);
      if (!group) continue;
      for (const { heir, share } of shares) {
        const bucket = heirTotalsByGroup[group];
        bucket.set(heir.id, (bucket.get(heir.id) ?? 0) + share);
      }
    }

    return sortHeirs(heirs)
      .filter((heir) => heir.status_hidup)
      .map((heir) => {
        const kai = heirTotalsByGroup.Kai.get(heir.id) ?? 0;
        const abah = heirTotalsByGroup["Abah"].get(heir.id) ?? 0;
        return { heir, kai, abah, total: kai + abah };
      });
  })();

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Bagi Hasil Waris
        </h1>
        <p className="text-sm text-muted-foreground">Memuat data...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Bagi Hasil Waris
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Satu data per orang untuk Waris Kai dan Waris Abah. Klik Edit untuk
          mengubah nama, subjek, porsi, atau nomor rekening.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {editingId && (
        <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <h2 className="text-base font-semibold">Edit Ahli Waris</h2>
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">Nama</span>
                <Input
                  required
                  placeholder="Nama lengkap"
                  value={form.nama}
                  onChange={(e) => setForm({ ...form, nama: e.target.value })}
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  Hubungan / Subjek
                </span>
                <select
                  value={form.hubungan}
                  onChange={(e) => {
                    const hubungan = e.target.value;
                    setForm({
                      ...form,
                      hubungan,
                      porsi_unit:
                        hubungan === "Anak laki-laki"
                          ? "2"
                          : hubungan === "Anak perempuan"
                            ? "1"
                            : "0",
                    });
                  }}
                  className="rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {hubunganChoices.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  Porsi Unit
                </span>
                <Input
                  type="number"
                  min={0}
                  step={1}
                  value={form.porsi_unit}
                  onChange={(e) =>
                    setForm({ ...form, porsi_unit: e.target.value })
                  }
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  Porsi Waris Kai (%)
                </span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  placeholder="0"
                  value={form.porsi_kai}
                  onChange={(e) =>
                    setForm({ ...form, porsi_kai: e.target.value })
                  }
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  Porsi Waris Abah (%)
                </span>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  placeholder="0"
                  value={form.porsi_abah}
                  onChange={(e) =>
                    setForm({ ...form, porsi_abah: e.target.value })
                  }
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">Bank</span>
                <Input
                  placeholder="BCA / BRI / Mandiri"
                  value={form.bank}
                  onChange={(e) => setForm({ ...form, bank: e.target.value })}
                />
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  No Rekening
                </span>
                <Input
                  inputMode="numeric"
                  placeholder="Nomor rekening"
                  value={form.no_rekening}
                  onChange={(e) =>
                    setForm({ ...form, no_rekening: e.target.value })
                  }
                />
              </label>

              <label className="flex items-center gap-2 pt-6 text-sm">
                <input
                  type="checkbox"
                  checked={form.status_hidup}
                  onChange={(e) =>
                    setForm({ ...form, status_hidup: e.target.checked })
                  }
                  className="size-4 rounded border-input accent-primary"
                />
                <span className="font-medium text-muted-foreground">
                  Masih hidup
                </span>
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving}>
                {saving ? "Menyimpan..." : "Perbarui Ahli Waris"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
                disabled={saving}
              >
                Batal
              </Button>
            </div>
          </form>
        </section>
      )}

      {heirs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Belum ada data ahli waris dan porsi. Jalankan{" "}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">
            supabase/fix_heirs.sql
          </code>{" "}
          di Supabase SQL Editor untuk mengisi daftar awal.
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {groups.map((group) => {
            const all = sortHeirs(heirs);
            const totalPorsi = activeHeirsOf(group).reduce(
              (sum, heir) => sum + porsiFor(heir, group),
              0,
            );
            return (
              <div
                key={group}
                className="rounded-xl border border-border bg-card p-5 text-card-foreground"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">
                    Waris {group}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    Total porsi {totalPorsi.toFixed(2)}%
                  </span>
                </div>
                {all.length === 0 ? (
                  <p className="mt-3 text-sm text-muted-foreground">
                    Belum ada porsi untuk Waris {group}.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-border text-sm">
                    {all.map((heir) => (
                      <li
                        key={heir.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <span className="flex flex-col">
                          <span>
                            <span className="font-medium">{heir.nama}</span>
                            <span className="ml-2 text-xs text-muted-foreground">
                              {heir.hubungan}
                            </span>
                            {!heir.status_hidup && (
                              <span className="ml-2 text-xs text-destructive">
                                Nonaktif
                              </span>
                            )}
                          </span>
                          {(heir.bank || heir.no_rekening) && (
                            <span className="text-xs text-muted-foreground">
                              Rek: {heir.bank ?? "-"} {heir.no_rekening ?? ""}
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="tabular-nums text-muted-foreground">
                            {porsiFor(heir, group).toFixed(2)}%
                          </span>
                          {isAdmin && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => startEdit(heir)}
                            >
                              Edit
                            </Button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      )}

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-semibold text-foreground">
            Pembagian Hasil Sewa Aktif
          </h2>
          <div className="inline-flex self-start rounded-lg border border-border bg-card p-1">
            <Button
              type="button"
              size="sm"
              variant={shareView === "aset" ? "default" : "ghost"}
              onClick={() => setShareView("aset")}
            >
              Detail per Aset
            </Button>
            <Button
              type="button"
              size="sm"
              variant={shareView === "keluarga" ? "default" : "ghost"}
              onClick={() => setShareView("keluarga")}
            >
              Total per Nama
            </Button>
          </div>
        </div>

        {rentals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
            Belum ada sewa aktif. Tambahkan di menu Sewa.
          </div>
        ) : shareView === "aset" ? (
          <div className="space-y-4">
            {rentals.map((rental) => {
              const { asset, group, list, totalPorsi, months, total, shares } =
                rentalShares(rental);
              const groupLabel = group ?? "";

              return (
                <div
                  key={rental.id}
                  className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground"
                >
                  <div className="flex flex-col gap-1 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium">
                        {asset?.nama ?? "Aset tidak ditemukan"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Penyewa {rental.penyewa} · {rental.tanggal_mulai} s/d{" "}
                        {rental.tanggal_selesai ?? "-"} ({months} bulan)
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-semibold tabular-nums">
                        {formatRupiah(total)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Hasil sewa · Waris {groupLabel || "-"}
                      </p>
                    </div>
                  </div>

                  {list.length === 0 || totalPorsi <= 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">
                      Belum ada ahli waris dengan porsi untuk Waris{" "}
                      {groupLabel || "-"}.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {shares.map(({ heir, share }) => (
                        <li
                          key={heir.id}
                          className="flex items-center justify-between gap-2 px-4 py-2.5"
                        >
                          <span className="flex flex-col">
                            <span>
                              <span className="font-medium">{heir.nama}</span>
                              <span className="ml-2 text-xs text-muted-foreground">
                                {porsiFor(heir, group as Group).toFixed(2)}%
                              </span>
                            </span>
                            {(heir.bank || heir.no_rekening) && (
                              <span className="text-xs text-muted-foreground">
                                Rek: {heir.bank ?? "-"}{" "}
                                {heir.no_rekening ?? ""}
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums font-medium">
                            {formatRupiah(share)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
            <div className="border-b border-border p-4">
              <p className="font-medium">Total per Nama</p>
              <p className="text-xs text-muted-foreground">
                Jumlah bagian tiap ahli waris dari semua sewa aktif.
              </p>
            </div>

            {familySummaries.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                Belum ada ahli waris aktif.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Nama</th>
                      <th className="px-4 py-3 text-right font-medium">
                        Waris Kai
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Waris Abah
                      </th>
                      <th className="px-4 py-3 text-right font-medium">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {familySummaries.map(({ heir, kai, abah, total }) => (
                      <tr key={heir.id} className="border-t border-border">
                        <td className="px-4 py-3">
                          <span className="font-medium">{heir.nama}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {heir.hubungan}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatRupiah(kai)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatRupiah(abah)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatRupiah(total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <TransferHistory heirs={heirs} />
    </div>
  );
}
