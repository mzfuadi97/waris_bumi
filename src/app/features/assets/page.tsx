"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../../supabase/config";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { toast } from "../../components/ui/toast";
import { AdminGate } from "../../components/auth/admin-gate";
import { useIsAdmin } from "../../lib/use-is-admin";

type Asset = {
  id: string;
  nama: string;
  jenis: string;
  status_waris: string;
  alamat: string | null;
  koordinat: string | null;
  nomor_sertifikat: string | null;
  nama_sertifikat: string | null;
  kondisi: string;
  foto: string | null;
  created_at: string;
};

const jenisOptions = [
  { value: "rumah", label: "Rumah" },
  { value: "ruko", label: "Toko" },
  { value: "tanah", label: "Tanah" },
  { value: "kebun", label: "Kebun" },
  { value: "lainnya", label: "Lainnya" },
];

const kondisiOptions = [
  { value: "disewa", label: "Disewa" },
  { value: "kosong", label: "Kosong" },
  { value: "dipakai_keluarga", label: "Dipakai Keluarga" },
];

function describeError(error: { code?: string; message: string }) {
  if (error.code === "42501") {
    return "Akses ditolak. Pastikan akun login ber-role admin dan bucket storage sudah diatur.";
  }
  return error.message;
}

function labelOf(options: { value: string; label: string }[], value: string) {
  return options.find((item) => item.value === value)?.label ?? value;
}

export default function AssetsPage() {
  const { isAdmin, loading: roleLoading } = useIsAdmin();
  if (roleLoading) {
    return (
      <p className="text-sm text-muted-foreground">Memeriksa akses...</p>
    );
  }
  if (!isAdmin) return <AdminGate />;
  return <AssetsPageContent />;
}

function AssetsPageContent() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    nama: "",
    jenis: "rumah",
    status_waris: "Kai",
    alamat: "",
    koordinat: "",
    nomor_sertifikat: "",
    nama_sertifikat: "",
    kondisi: "kosong",
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const resetForm = () => {
    setForm({
      nama: "",
      jenis: "rumah",
      status_waris: "Kai",
      alamat: "",
      koordinat: "",
      nomor_sertifikat: "",
      nama_sertifikat: "",
      kondisi: "kosong",
    });
    setPhoto(null);
    setEditingId(null);
  };

  const startEdit = (asset: Asset) => {
    setEditingId(asset.id);
    setForm({
      nama: asset.nama,
      jenis: asset.jenis,
      status_waris: asset.status_waris,
      alamat: asset.alamat ?? "",
      koordinat: asset.koordinat ?? "",
      nomor_sertifikat: asset.nomor_sertifikat ?? "",
      nama_sertifikat: asset.nama_sertifikat ?? "",
      kondisi: asset.kondisi,
    });
    setPhoto(null);
    setError(null);
  };

  const fetchAssets = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("assets")
      .select("*")
      .order("created_at", { ascending: false });

    if (fetchError) {
      setError(describeError(fetchError));
    } else {
      setError(null);
      const list = (data ?? []) as Asset[];
      setAssets(list);

      const entries = await Promise.all(
        list
          .filter((asset) => asset.foto)
          .map(async (asset) => {
            const { data: signed } = await supabase.storage
              .from("assets")
              .createSignedUrl(asset.foto as string, 3600);
            return [asset.id, signed?.signedUrl ?? ""] as const;
          }),
      );
      setPhotoUrls(Object.fromEntries(entries.filter(([, url]) => url)));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error: fetchError } = await supabase
        .from("assets")
        .select("*")
        .order("created_at", { ascending: false });
      if (!active) return;
      if (fetchError) {
        setError(describeError(fetchError));
        setLoading(false);
        return;
      }
      const list = (data ?? []) as Asset[];
      setAssets(list);
      const entries = await Promise.all(
        list
          .filter((asset) => asset.foto)
          .map(async (asset) => {
            const { data: signed } = await supabase.storage
              .from("assets")
              .createSignedUrl(asset.foto as string, 3600);
            return [asset.id, signed?.signedUrl ?? ""] as const;
          }),
      );
      if (!active) return;
      setPhotoUrls(Object.fromEntries(entries.filter(([, url]) => url)));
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
    setError(null);

    try {
      const existing = editingId
        ? assets.find((asset) => asset.id === editingId)
        : null;
      let fotoPath: string | null = existing?.foto ?? null;
      if (photo) {
        const safeName = photo.name.replace(/[^A-Za-z0-9._-]+/g, "-");
        const newPath = `${crypto.randomUUID()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("assets")
          .upload(newPath, photo, { contentType: photo.type });
        if (uploadError) {
          const message = `Upload gambar gagal: ${uploadError.message}. Pastikan bucket "assets" dan policy sudah dibuat.`;
          setError(message);
          toast.error(message);
          return;
        }
        fotoPath = newPath;
      }

      const payload = {
        ...form,
        alamat: form.alamat.trim() || null,
        koordinat: form.koordinat.trim() || null,
        nomor_sertifikat: form.nomor_sertifikat.trim() || null,
        nama_sertifikat: form.nama_sertifikat.trim() || null,
        foto: fotoPath,
      };

      const { error: saveError } = editingId
        ? await supabase.from("assets").update(payload).eq("id", editingId)
        : await supabase.from("assets").insert(payload);

      if (saveError) {
        if (photo && fotoPath) {
          await supabase.storage.from("assets").remove([fotoPath]);
        }
        const message = describeError(saveError);
        setError(message);
        toast.error(`Gagal menyimpan aset: ${message}`);
        return;
      }

      if (photo && existing?.foto && existing.foto !== fotoPath) {
        await supabase.storage.from("assets").remove([existing.foto]);
      }

      const wasEditing = Boolean(editingId);
      resetForm();
      toast.success(
        wasEditing
          ? "Aset berhasil diperbarui."
          : "Aset berhasil disimpan.",
      );
      await fetchAssets();
    } finally {
      setSaving(false);
    }
  };

  const deleteAsset = async (asset: Asset) => {
    if (!window.confirm(`Hapus aset "${asset.nama}"?`)) return;
    const { error: deleteError } = await supabase
      .from("assets")
      .delete()
      .eq("id", asset.id);
    if (deleteError) {
      const message = describeError(deleteError);
      setError(message);
      toast.error(`Gagal menghapus aset: ${message}`);
      return;
    }
    if (asset.foto) {
      await supabase.storage.from("assets").remove([asset.foto]);
    }
    toast.success("Aset berhasil dihapus.");
    fetchAssets();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Data Aset
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Data aset Waris Kai dan Waris Abah beserta foto.
        </p>
      </div>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <h2 className="text-base font-semibold">
          {editingId ? "Edit Aset" : "Tambah Aset"}
        </h2>
        <form
          onSubmit={handleSubmit}
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Nama Aset</span>
            <Input
              placeholder="Contoh: Rumah Jl. Melati"
              value={form.nama}
              onChange={(e) => setForm({ ...form, nama: e.target.value })}
              required
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Jenis</span>
            <select
              value={form.jenis}
              onChange={(e) => setForm({ ...form, jenis: e.target.value })}
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {jenisOptions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Status Waris
            </span>
            <select
              value={form.status_waris}
              onChange={(e) =>
                setForm({ ...form, status_waris: e.target.value })
              }
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="Kai">Waris Kai</option>
              <option value="Abah">Waris Abah</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-muted-foreground">Alamat</span>
            <Input
              placeholder="Alamat aset"
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Kondisi</span>
            <select
              value={form.kondisi}
              onChange={(e) => setForm({ ...form, kondisi: e.target.value })}
              className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {kondisiOptions.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">Koordinat</span>
            <Input
              placeholder="-6.2, 106.8"
              value={form.koordinat}
              onChange={(e) => setForm({ ...form, koordinat: e.target.value })}
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Nomor Sertifikat
            </span>
            <Input
              value={form.nomor_sertifikat}
              onChange={(e) =>
                setForm({ ...form, nomor_sertifikat: e.target.value })
              }
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Nama Sertifikat
            </span>
            <Input
              value={form.nama_sertifikat}
              onChange={(e) =>
                setForm({ ...form, nama_sertifikat: e.target.value })
              }
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-muted-foreground">
              Foto Aset (JPG/PNG/WEBP)
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
              className="block w-full cursor-pointer rounded-lg border border-input bg-card px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
            <Button type="submit" disabled={saving}>
              {saving
                ? "Menyimpan..."
                : editingId
                  ? "Perbarui Aset"
                  : "Simpan Aset"}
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

      {loading ? (
        <p className="text-sm text-muted-foreground">Memuat aset...</p>
      ) : assets.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Belum ada aset.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((asset) => (
            <article
              key={asset.id}
              className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground"
            >
              {photoUrls[asset.id] ? (
                <div className="aspect-video w-full bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoUrls[asset.id]}
                    alt={asset.nama}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex aspect-video w-full items-center justify-center bg-muted text-xs text-muted-foreground">
                  Tanpa foto
                </div>
              )}
              <div className="space-y-1 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-medium">{asset.nama}</h3>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                      asset.status_waris === "Kai"
                        ? "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300"
                        : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                    }`}
                  >
                    Waris {asset.status_waris}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {labelOf(jenisOptions, asset.jenis)} ·{" "}
                  {labelOf(kondisiOptions, asset.kondisi)}
                </p>
                {asset.alamat && (
                  <p className="text-sm text-muted-foreground">{asset.alamat}</p>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => startEdit(asset)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => deleteAsset(asset)}
                    className="text-destructive hover:text-destructive"
                  >
                    Hapus
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
