"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../../supabase/config";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { toast } from "../../components/ui/toast";

type Heir = { id: string; nama: string; hubungan: string };

type Transfer = {
  id: string;
  periode: string;
  penerima_id: string | null;
  nominal: number;
  catatan: string | null;
  created_at: string;
};

const emptyForm = { penerima_id: "", periode: "", nominal: "", catatan: "" };

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function selectTransfers() {
  return supabase
    .from("distributions")
    .select("id, periode, penerima_id, nominal, catatan, created_at")
    .order("created_at", { ascending: false });
}

export function TransferHistory({ heirs }: { heirs: Heir[] }) {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { data, error: fetchError } = await selectTransfers();
    setError(fetchError?.message ?? null);
    setTransfers((data ?? []) as Transfer[]);
  }, []);

  useEffect(() => {
    let active = true;
    selectTransfers().then(({ data, error: fetchError }) => {
      if (!active) return;
      setError(fetchError?.message ?? null);
      setTransfers((data ?? []) as Transfer[]);
    });
    return () => {
      active = false;
    };
  }, []);

  const heirName = (id: string | null) => {
    const heir = heirs.find((item) => item.id === id);
    return heir ? `${heir.nama} (${heir.hubungan})` : "-";
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    const { error: saveError } = await supabase.from("distributions").insert({
      penerima_id: form.penerima_id,
      periode: form.periode,
      nominal: Math.round(Number(form.nominal)),
      catatan: form.catatan.trim() || null,
      admin_id: userData.user?.id ?? null,
    });
    setSaving(false);
    if (saveError) {
      toast.error(`Gagal menyimpan transfer: ${saveError.message}`);
      return;
    }
    setForm(emptyForm);
    toast.success("Transfer dicatat.");
    refresh();
  };

  const remove = async (id: string) => {
    if (!window.confirm("Hapus catatan transfer ini?")) return;
    const { error: deleteError } = await supabase
      .from("distributions")
      .delete()
      .eq("id", id);
    if (deleteError) {
      toast.error(`Gagal menghapus: ${deleteError.message}`);
      return;
    }
    refresh();
  };

  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-foreground">
        Riwayat Transfer
      </h2>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-muted-foreground">Penerima</span>
          <select
            required
            value={form.penerima_id}
            onChange={(e) =>
              setForm({ ...form, penerima_id: e.target.value })
            }
            className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Pilih ahli waris</option>
            {heirs.map((heir) => (
              <option key={heir.id} value={heir.id}>
                {heir.nama} ({heir.hubungan})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-muted-foreground">Periode</span>
          <Input
            type="month"
            required
            value={form.periode}
            onChange={(e) => setForm({ ...form, periode: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-muted-foreground">Nominal</span>
          <Input
            type="number"
            min={1}
            inputMode="numeric"
            required
            value={form.nominal}
            onChange={(e) => setForm({ ...form, nominal: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-muted-foreground">Catatan</span>
          <Input
            placeholder="Bank / keterangan"
            value={form.catatan}
            onChange={(e) => setForm({ ...form, catatan: e.target.value })}
          />
        </label>
        <div className="sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Catat Transfer"}
          </Button>
        </div>
      </form>

      <div className="overflow-x-auto rounded-xl border border-border bg-card text-card-foreground">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Dicatat</th>
              <th className="px-4 py-3 font-medium">Periode</th>
              <th className="px-4 py-3 font-medium">Penerima</th>
              <th className="px-4 py-3 font-medium">Nominal</th>
              <th className="px-4 py-3 font-medium">Catatan</th>
              <th className="px-4 py-3 text-right font-medium">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {transfers.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-4 py-8 text-center text-muted-foreground"
                >
                  Belum ada riwayat transfer.
                </td>
              </tr>
            ) : (
              transfers.map((transfer) => (
                <tr key={transfer.id} className="border-t border-border">
                  <td className="px-4 py-3 tabular-nums">
                    {new Date(transfer.created_at).toLocaleDateString("id-ID")}
                  </td>
                  <td className="px-4 py-3">{transfer.periode}</td>
                  <td className="px-4 py-3">
                    {heirName(transfer.penerima_id)}
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {formatRupiah(transfer.nominal)}
                  </td>
                  <td className="px-4 py-3">{transfer.catatan ?? "-"}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => remove(transfer.id)}
                      className="text-destructive hover:text-destructive"
                    >
                      Hapus
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
