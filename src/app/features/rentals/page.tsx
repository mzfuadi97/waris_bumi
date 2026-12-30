"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../../supabase/config";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { toast } from "../../components/ui/toast";
import { AdminGate } from "../../components/auth/admin-gate";
import { useIsAdmin } from "../../lib/use-is-admin";

type AssetOption = {
  id: string;
  nama: string;
  status_waris: string;
};

type Rental = {
  id: string;
  aset_id: string | null;
  penyewa: string;
  kontak: string | null;
  tanggal_mulai: string;
  tanggal_selesai: string | null;
  harga_bulan: number;
  harga_tahun: number | null;
  deposit: number | null;
  file_perjanjian: string | null;
  status: string;
  created_at: string;
};

const statusOptions = [
  { value: "aktif", label: "Aktif" },
  { value: "selesai", label: "Selesai" },
  { value: "dihentikan", label: "Dihentikan" },
];

const statusStyles: Record<string, string> = {
  aktif:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  selesai: "bg-muted text-muted-foreground",
  dihentikan: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};

function describeError(error: { code?: string; message: string }) {
  if (error.code === "42501") {
    return "Akses ditolak. Pastikan akun login ber-role admin dan bucket storage sudah diatur.";
  }
  return error.message;
}

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function statusLabel(value: string) {
  return statusOptions.find((item) => item.value === value)?.label ?? value;
}

export default function RentalsPage() {
  const { isAdmin, loading: roleLoading } = useIsAdmin();
  if (roleLoading) {
    return (
      <p className="text-sm text-muted-foreground">Memeriksa akses...</p>
    );
  }
  if (!isAdmin) return <AdminGate />;
  return <RentalsPageContent />;
}

function RentalsPageContent() {
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    aset_id: "",
    penyewa: "",
    kontak: "",
    tanggal_mulai: "",
    tanggal_selesai: "",
    harga_juta: "",
    satuan: "bulan",
    deposit_juta: "",
  });
  const [image, setImage] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setForm({
      aset_id: "",
      penyewa: "",
      kontak: "",
      tanggal_mulai: "",
      tanggal_selesai: "",
      harga_juta: "",
      satuan: "bulan",
      deposit_juta: "",
    });
    setImage(null);
    setEditingId(null);
  };

  const startEdit = (rental: Rental) => {
    setEditingId(rental.id);
    const isYearly = Boolean(rental.harga_tahun);
    const juta = isYearly
      ? (rental.harga_tahun ?? 0) / 1_000_000
      : rental.harga_bulan / 1_000_000;
    setForm({
      aset_id: rental.aset_id ?? "",
      penyewa: rental.penyewa,
      kontak: rental.kontak ?? "",
      tanggal_mulai: rental.tanggal_mulai,
      tanggal_selesai: rental.tanggal_selesai ?? "",
      harga_juta: String(juta),
      satuan: isYearly ? "tahun" : "bulan",
      deposit_juta: rental.deposit ? String(rental.deposit / 1_000_000) : "",
    });
    setImage(null);
    setError(null);
  };

  const fetchData = useCallback(async () => {
    const [rentalsRes, assetsRes] = await Promise.all([
      supabase.from("rentals").select("*").order("created_at", { ascending: false }),
      supabase.from("assets").select("id, nama, status_waris").order("nama"),
    ]);

    if (rentalsRes.error) setError(describeError(rentalsRes.error));
    else if (assetsRes.error) setError(describeError(assetsRes.error));
    else {
      setError(null);
      setRentals((rentalsRes.data ?? []) as Rental[]);
      setAssets((assetsRes.data ?? []) as AssetOption[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const [rentalsRes, assetsRes] = await Promise.all([
        supabase.from("rentals").select("*").order("created_at", { ascending: false }),
        supabase.from("assets").select("id, nama, status_waris").order("nama"),
      ]);
      if (!active) return;
      if (rentalsRes.error) setError(describeError(rentalsRes.error));
      else if (assetsRes.error) setError(describeError(assetsRes.error));
      else {
        setRentals((rentalsRes.data ?? []) as Rental[]);
        setAssets((assetsRes.data ?? []) as AssetOption[]);
      }
      setLoading(false);
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!form.aset_id) {
      const message = "Pilih aset terlebih dahulu. Tambahkan aset bila belum ada.";
      setError(message);
      toast.error(message);
      return;
    }
    const hargaJuta = Number(form.harga_juta);
    if (!Number.isFinite(hargaJuta) || hargaJuta <= 0) {
      const message = "Harga sewa harus lebih dari 0.";
      setError(message);
      toast.error(message);
      return;
    }
    if (
      form.tanggal_selesai &&
      form.tanggal_selesai < form.tanggal_mulai
    ) {
      const message = "Tanggal selesai tidak boleh sebelum tanggal mulai.";
      setError(message);
      toast.error(message);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const existing = editingId
        ? rentals.find((rental) => rental.id === editingId)
        : null;
      let filePath: string | null = existing?.file_perjanjian ?? null;
      if (image) {
        const safeName = image.name.replace(/[^A-Za-z0-9._-]+/g, "-");
        const newPath = `${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("rentals")
          .upload(newPath, image, { contentType: image.type });
        if (uploadError) {
          const message = `Upload gambar gagal: ${uploadError.message}. Pastikan bucket "rentals" dan policy sudah dibuat.`;
          setError(message);
          toast.error(message);
          return;
        }
        filePath = newPath;
      }

      const hargaRupiah = Math.round(hargaJuta * 1_000_000);
      const depositJuta = Number(form.deposit_juta);

      const payload = {
        aset_id: form.aset_id,
        penyewa: form.penyewa.trim(),
        kontak: form.kontak.trim() || null,
        tanggal_mulai: form.tanggal_mulai,
        tanggal_selesai: form.tanggal_selesai || null,
        harga_bulan:
          form.satuan === "bulan"
            ? hargaRupiah
            : Math.round(hargaRupiah / 12),
        harga_tahun: form.satuan === "tahun" ? hargaRupiah : null,
        deposit:
          form.deposit_juta && Number.isFinite(depositJuta)
            ? Math.round(depositJuta * 1_000_000)
            : null,
        file_perjanjian: filePath,
      };

      const { error: saveError } = editingId
        ? await supabase.from("rentals").update(payload).eq("id", editingId)
        : await supabase
            .from("rentals")
            .insert({ ...payload, status: "aktif" });

      if (saveError) {
        if (image && filePath) {
          await supabase.storage.from("rentals").remove([filePath]);
        }
        const message = describeError(saveError);
        setError(message);
        toast.error(`Gagal menyimpan sewa: ${message}`);
        return;
      }

      if (image && existing?.file_perjanjian && existing.file_perjanjian !== filePath) {
        await supabase.storage
          .from("rentals")
          .remove([existing.file_perjanjian]);
      }

      await supabase
        .from("assets")
        .update({ kondisi: "disewa" })
        .eq("id", form.aset_id);

      const wasEditing = Boolean(editingId);
      resetForm();
      toast.success(
        wasEditing
          ? "Data sewa berhasil diperbarui."
          : "Data sewa berhasil disimpan.",
      );
      await fetchData();
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    const rental = rentals.find((item) => item.id === id);
    const { error: updateError } = await supabase
      .from("rentals")
      .update({ status })
      .eq("id", id);
    if (updateError) {
      const message = describeError(updateError);
      setError(message);
      toast.error(`Gagal mengubah status sewa: ${message}`);
      return;
    }
    if (rental?.aset_id && status !== "aktif") {
      await supabase
        .from("assets")
        .update({ kondisi: "kosong" })
        .eq("id", rental.aset_id);
    }
    toast.success("Status sewa diperbarui.");
    fetchData();
  };

  const viewImage = async (rental: Rental) => {
    if (!rental.file_perjanjian) return;
    const { data, error: signError } = await supabase.storage
      .from("rentals")
      .createSignedUrl(rental.file_perjanjian, 60);
    if (signError || !data?.signedUrl) {
      setError(
        `Gagal membuka file: ${signError?.message ?? "tautan tidak tersedia"}`,
      );
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const deleteRental = async (rental: Rental) => {
    if (!window.confirm("Hapus data sewa ini?")) return;
    const { error: deleteError } = await supabase
      .from("rentals")
      .delete()
      .eq("id", rental.id);
    if (deleteError) {
      const message = describeError(deleteError);
      setError(message);
      toast.error(`Gagal menghapus sewa: ${message}`);
      return;
    }
    if (rental.file_perjanjian) {
      await supabase.storage.from("rentals").remove([rental.file_perjanjian]);
    }
    toast.success("Data sewa berhasil dihapus.");
    fetchData();
  };

  const assetName = (id: string | null) =>
    assets.find((asset) => asset.id === id)?.nama ?? "-";
  const assetGroup = (id: string | null) =>
    assets.find((asset) => asset.id === id)?.status_waris ?? "-";

  const rentedAssetIds = new Set(
    rentals
      .filter(
        (rental) =>
          rental.status === "aktif" &&
          rental.id !== editingId &&
          rental.aset_id,
      )
      .map((rental) => rental.aset_id as string),
  );
  const availableAssets = assets.filter(
    (asset) => !rentedAssetIds.has(asset.id),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Data Sewa
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Catat penyewa, periode sewa, harga, dan gambar perjanjian. Bagi hasil
          dihitung di menu Bagi Hasil.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <h2 className="text-base font-semibold">
          {editingId ? "Edit Sewa" : "Tambah Sewa"}
        </h2>
        {assets.length === 0 ? (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
            Belum ada aset. Tambahkan aset dulu di menu Data Aset.
          </p>
        ) : availableAssets.length === 0 ? (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
            Semua aset sudah memiliki sewa aktif.
          </p>
        ) : null}
        <form
          onSubmit={handleSubmit}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Nama Aset</span>
            <select
              value={form.aset_id}
              onChange={(e) => setForm({ ...form, aset_id: e.target.value })}
              required
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Pilih aset</option>
              {availableAssets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.nama} (Waris {asset.status_waris})
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Penyewa</span>
            <Input
              placeholder="Nama penyewa"
              value={form.penyewa}
              onChange={(e) => setForm({ ...form, penyewa: e.target.value })}
              required
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Kontak</span>
            <Input
              placeholder="No. HP / WhatsApp"
              value={form.kontak}
              onChange={(e) => setForm({ ...form, kontak: e.target.value })}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Sewa Awal
            </span>
            <Input
              type="date"
              value={form.tanggal_mulai}
              onChange={(e) =>
                setForm({ ...form, tanggal_mulai: e.target.value })
              }
              required
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Sewa Akhir
            </span>
            <Input
              type="date"
              value={form.tanggal_selesai}
              onChange={(e) =>
                setForm({ ...form, tanggal_selesai: e.target.value })
              }
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Harga Sewa (juta)
            </span>
            <div className="flex gap-2">
              <Input
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                placeholder="Contoh: 36"
                value={form.harga_juta}
                onChange={(e) =>
                  setForm({ ...form, harga_juta: e.target.value })
                }
                required
              />
              <select
                aria-label="Satuan harga sewa"
                value={form.satuan}
                onChange={(e) =>
                  setForm({ ...form, satuan: e.target.value })
                }
                className="h-10 shrink-0 rounded-lg border border-input bg-card px-2 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="bulan">/ bulan</option>
                <option value="tahun">/ tahun</option>
              </select>
            </div>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Deposit (juta, opsional)
            </span>
            <Input
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              value={form.deposit_juta}
              onChange={(e) =>
                setForm({ ...form, deposit_juta: e.target.value })
              }
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-muted-foreground">
              Gambar Perjanjian / Bukti Sewa (JPG/PNG/PDF)
            </span>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setImage(e.target.files?.[0] ?? null)}
              className="block w-full cursor-pointer rounded-lg border border-input bg-card px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
            <Button
              type="submit"
              disabled={saving || availableAssets.length === 0}
            >
              {saving
                ? "Menyimpan..."
                : editingId
                  ? "Perbarui Sewa"
                  : "Simpan Sewa"}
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

      <section className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Aset</th>
                <th className="px-4 py-3 font-medium">Penyewa</th>
                <th className="px-4 py-3 font-medium">Periode</th>
                <th className="px-4 py-3 font-medium">Harga</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    Memuat sewa...
                  </td>
                </tr>
              ) : rentals.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    Belum ada data sewa.
                  </td>
                </tr>
              ) : (
                rentals.map((rental) => (
                  <tr
                    key={rental.id}
                    className="border-t border-border align-middle"
                  >
                    <td className="px-4 py-3">
                      <p className="font-medium">{assetName(rental.aset_id)}</p>
                      <p className="text-xs text-muted-foreground">
                        Waris {assetGroup(rental.aset_id)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p>{rental.penyewa}</p>
                      {rental.kontak && (
                        <p className="text-xs text-muted-foreground">
                          {rental.kontak}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <p>{rental.tanggal_mulai}</p>
                      <p className="text-xs text-muted-foreground">
                        s/d {rental.tanggal_selesai ?? "-"}
                      </p>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <p>{formatRupiah(rental.harga_bulan)}/bulan</p>
                      {rental.harga_tahun && (
                        <p className="text-xs text-muted-foreground">
                          {formatRupiah(rental.harga_tahun)}/tahun
                        </p>
                      )}
                      {rental.deposit ? (
                        <p className="text-xs text-muted-foreground">
                          Deposit {formatRupiah(rental.deposit)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          statusStyles[rental.status] ?? statusStyles.selesai
                        }`}
                      >
                        {statusLabel(rental.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <select
                          aria-label="Ubah status sewa"
                          value={rental.status}
                          onChange={(e) =>
                            updateStatus(rental.id, e.target.value)
                          }
                          className="h-9 rounded-lg border border-input bg-card px-2 text-xs text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {statusOptions.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                        {rental.file_perjanjian && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => viewImage(rental)}
                          >
                            Lihat Gambar
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => startEdit(rental)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => deleteRental(rental)}
                          className="text-destructive hover:text-destructive"
                        >
                          Hapus
                        </Button>
                      </div>
                    </td>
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
