"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../../supabase/config";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { toast } from "../../components/ui/toast";
import { useIsAdmin } from "../../lib/use-is-admin";
import { WaReminder } from "./wa-reminder";

type Bill = {
  id: string;
  month: string;
  category: string;
  nominal: number;
  tanggung_jawab: string | null;
  jatuh_tempo: string;
  status: string;
  keterangan: string | null;
};

type NewBill = {
  month: string;
  category: string;
  nominal: string;
  tanggung_jawab: string;
  jatuh_tempo: string;
  status: string;
};

const categories = [
  { value: "listrik", label: "Listrik" },
  { value: "air", label: "Air" },
  { value: "internet", label: "Internet" },
  { value: "gas", label: "Gas" },
  { value: "belanja_dapur", label: "Belanja Dapur" },
  { value: "gaji_art", label: "Gaji ART" },
  { value: "iuran_lingkungan", label: "Iuran Lingkungan" },
  { value: "pajak", label: "Pajak (PBB)" },
  { value: "perbaikan", label: "Perbaikan" },
  { value: "lainnya", label: "Lainnya" },
];

const statuses = [
  { value: "belum_bayar", label: "Belum Bayar" },
  { value: "setengah", label: "Sebagian" },
  { value: "menunggu_verifikasi", label: "Menunggu Verifikasi" },
  { value: "lunas", label: "Lunas" },
  { value: "terlambat", label: "Terlambat" },
];

const statusStyles: Record<string, string> = {
  lunas:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  terlambat: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  setengah:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  menunggu_verifikasi:
    "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  belum_bayar: "bg-muted text-muted-foreground",
};

const emptyBill: NewBill = {
  month: "",
  category: "listrik",
  nominal: "",
  tanggung_jawab: "",
  jatuh_tempo: "",
  status: "belum_bayar",
};

function categoryLabel(value: string) {
  return categories.find((item) => item.value === value)?.label ?? value;
}

function statusLabel(value: string) {
  return statuses.find((item) => item.value === value)?.label ?? value;
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function describeError(error: { code?: string; message: string }) {
  if (error.code === "42501") {
    return "Akses ditolak. Pastikan akun yang login sudah ber-status admin di tabel profiles.";
  }
  return error.message;
}

export default function BillsPage() {
  const { isAdmin } = useIsAdmin();
  const [bills, setBills] = useState<Bill[]>([]);
  const [newBill, setNewBill] = useState<NewBill>(emptyBill);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setNewBill(emptyBill);
    setEditingId(null);
  };

  const startEdit = (bill: Bill) => {
    setEditingId(bill.id);
    setNewBill({
      month: bill.month,
      category: bill.category,
      nominal: String(bill.nominal),
      tanggung_jawab: bill.tanggung_jawab ?? "",
      jatuh_tempo: bill.jatuh_tempo,
      status: bill.status,
    });
    setError(null);
  };

  const fetchBills = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("bills")
      .select("*")
      .order("jatuh_tempo", { ascending: false });

    if (fetchError) {
      setError(describeError(fetchError));
    } else {
      setError(null);
      setBills((data ?? []) as Bill[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error: fetchError } = await supabase
        .from("bills")
        .select("*")
        .order("jatuh_tempo", { ascending: false });
      if (!active) return;
      if (fetchError) setError(describeError(fetchError));
      else setBills((data ?? []) as Bill[]);
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      ...newBill,
      nominal: Number(newBill.nominal),
    };
    const { error: saveError } = editingId
      ? await supabase.from("bills").update(payload).eq("id", editingId)
      : await supabase.from("bills").insert(payload);
    setSaving(false);

    if (saveError) {
      const message = describeError(saveError);
      setError(message);
      toast.error(`Gagal menyimpan tagihan: ${message}`);
      return;
    }

    const wasEditing = Boolean(editingId);
    resetForm();
    toast.success(
      wasEditing
        ? "Tagihan berhasil diperbarui."
        : "Tagihan berhasil disimpan.",
    );
    fetchBills();
  };

  const updateStatus = async (id: string, status: string) => {
    const { error: updateError } = await supabase
      .from("bills")
      .update({ status })
      .eq("id", id);

    if (updateError) {
      const message = describeError(updateError);
      setError(message);
      toast.error(`Gagal mengubah status: ${message}`);
      return;
    }
    toast.success("Status tagihan diperbarui.");
    fetchBills();
  };

  const deleteBill = async (id: string) => {
    if (!window.confirm("Hapus tagihan ini?")) return;
    const { error: deleteError } = await supabase
      .from("bills")
      .delete()
      .eq("id", id);

    if (deleteError) {
      const message = describeError(deleteError);
      setError(message);
      toast.error(`Gagal menghapus tagihan: ${message}`);
      return;
    }
    toast.success("Tagihan berhasil dihapus.");
    fetchBills();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Tagihan Bulanan
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Catat kebutuhan rutin, nominal, jatuh tempo, dan status pembayaran.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <h2 className="text-base font-semibold">
          {editingId ? "Edit Tagihan" : "Tambah Tagihan"}
        </h2>
        <form
          onSubmit={handleSubmit}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Bulan</span>
            <Input
              type="month"
              value={newBill.month}
              onChange={(e) =>
                setNewBill({ ...newBill, month: e.target.value })
              }
              required
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Kategori</span>
            <select
              value={newBill.category}
              onChange={(e) =>
                setNewBill({ ...newBill, category: e.target.value })
              }
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {categories.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Nominal</span>
            <Input
              type="number"
              min={0}
              inputMode="numeric"
              placeholder="0"
              value={newBill.nominal}
              onChange={(e) =>
                setNewBill({ ...newBill, nominal: e.target.value })
              }
              required
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Penanggung Jawab
            </span>
            <Input
              placeholder="Nama admin"
              value={newBill.tanggung_jawab}
              onChange={(e) =>
                setNewBill({ ...newBill, tanggung_jawab: e.target.value })
              }
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Jatuh Tempo
            </span>
            <Input
              type="date"
              value={newBill.jatuh_tempo}
              onChange={(e) =>
                setNewBill({ ...newBill, jatuh_tempo: e.target.value })
              }
              required
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Status</span>
            <select
              value={newBill.status}
              onChange={(e) =>
                setNewBill({ ...newBill, status: e.target.value })
              }
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {statuses.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
            <Button type="submit" disabled={saving}>
              {saving
                ? "Menyimpan..."
                : editingId
                  ? "Perbarui Tagihan"
                  : "Simpan Tagihan"}
            </Button>
            {editingId && (
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
                disabled={saving}
              >
                Batal
              </Button>
            )}
          </div>
        </form>
      </section>

      <WaReminder
        bills={bills
          .filter((bill) => bill.status !== "lunas")
          .map((bill) => ({ ...bill, label: categoryLabel(bill.category) }))}
      />

      <section className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Bulan</th>
                <th className="px-4 py-3 font-medium">Kategori</th>
                <th className="px-4 py-3 font-medium">Nominal</th>
                <th className="px-4 py-3 font-medium">Jatuh Tempo</th>
                <th className="px-4 py-3 font-medium">Status</th>
                {isAdmin && (
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 6 : 5}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    Memuat tagihan...
                  </td>
                </tr>
              ) : bills.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 6 : 5}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    Belum ada tagihan.
                  </td>
                </tr>
              ) : (
                bills.map((bill) => (
                  <tr
                    key={bill.id}
                    className="border-t border-border align-middle"
                  >
                    <td className="px-4 py-3 font-medium">{bill.month}</td>
                    <td className="px-4 py-3">
                      <p>{categoryLabel(bill.category)}</p>
                      {bill.keterangan && (
                        <p className="text-xs text-muted-foreground">
                          {bill.keterangan}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatRupiah(bill.nominal)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {bill.jatuh_tempo}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          statusStyles[bill.status] ?? statusStyles.belum_bayar
                        }`}
                      >
                        {statusLabel(bill.status)}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <select
                            aria-label={`Ubah status ${bill.category} ${bill.month}`}
                            value={bill.status}
                            onChange={(e) =>
                              updateStatus(bill.id, e.target.value)
                            }
                            className="h-9 rounded-lg border border-input bg-card px-2 text-xs text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {statuses.map((item) => (
                              <option key={item.value} value={item.value}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => startEdit(bill)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => deleteBill(bill.id)}
                            className="text-destructive hover:text-destructive"
                          >
                            Hapus
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
