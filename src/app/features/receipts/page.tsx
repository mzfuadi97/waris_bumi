"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../../supabase/config";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { toast } from "../../components/ui/toast";

type ReceiptItem = { nama: string; harga: number };

type Receipt = {
  id: string;
  filename: string;
  original_name: string;
  url: string;
  tanggal: string | null;
  toko: string | null;
  total: number | null;
  items: ReceiptItem[] | null;
  bulan: string | null;
  created_at: string;
};

type DraftItem = { nama: string; harga: string };

type Draft = {
  toko: string;
  total: string;
  items: DraftItem[];
};

const billCategories = [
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

function todayLocal() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function formatRupiah(value: number | null) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);
}

function describeError(error: { code?: string; message: string }) {
  if (error.code === "42501") {
    return "Akses ditolak. Pastikan akun login ber-role admin dan bucket storage sudah diatur.";
  }
  if (/keterangan|receipt_id|receipt_item_index/i.test(error.message)) {
    return `${error.message}. Jalankan supabase/fix_bills_receipt.sql di Supabase SQL Editor.`;
  }
  return error.message;
}

function parseAmount(raw: string): number | null {
  const match = raw.match(/\d[\d.,]*/);
  if (!match) return null;
  let token = match[0].replace(/[.,]+$/, "");
  const lastSep = Math.max(token.lastIndexOf("."), token.lastIndexOf(","));
  if (lastSep !== -1) {
    const decimals = token.length - lastSep - 1;
    if (decimals === 3) {
      token = token.replace(/[.,]/g, "");
    } else if (decimals === 2) {
      token = token.replace(/\./g, "").replace(",", ".");
    } else {
      token = token.replace(/[.,]/g, "");
    }
  }
  const value = Number(token);
  return Number.isFinite(value) ? Math.round(value) : null;
}

function parseReceiptText(text: string): {
  toko: string;
  total: number | null;
  items: ReceiptItem[];
} {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const totalKeywords =
    /(grand\s*total|total\s*bayar|total\s*belanja|jumlah\s*bayar|total|bayar|tunai)/i;
  const ignoreKeywords =
    /(diskon|kembali|kembalian|ppn|pajak|subtotal|sub\s*total|qty|item|kasir|tanggal|no\s*\.?\s*struk|struk)/i;

  let total: number | null = null;
  const amounts: number[] = [];

  for (const line of lines) {
    const amount = parseAmount(line);
    if (amount !== null) amounts.push(amount);
    if (totalKeywords.test(line) && !ignoreKeywords.test(line)) {
      const parsed = parseAmount(line);
      if (parsed !== null && (total === null || parsed > total)) {
        total = parsed;
      }
    }
  }

  if (total === null && amounts.length > 0) {
    total = Math.max(...amounts);
  }

  const items: ReceiptItem[] = [];
  for (const line of lines) {
    if (totalKeywords.test(line) || ignoreKeywords.test(line)) continue;
    if (!/\d/.test(line)) continue;
    const match = line.match(/^(.*?[A-Za-z].*?)\s+([\d][\d.,]*)\s*$/);
    if (!match) continue;
    const nama = match[1].replace(/[^A-Za-z0-9 .\-/]+/g, "").trim();
    const harga = parseAmount(match[2]);
    if (nama.length >= 2 && harga !== null && harga > 0 && harga <= 100000000) {
      items.push({ nama, harga });
    }
    if (items.length >= 40) break;
  }

  const tokoLine =
    lines.find(
      (line) =>
        /[A-Za-z]{3,}/.test(line) &&
        !totalKeywords.test(line) &&
        !/^(jl|jalan|telp|tlp|wa|no|tanggal|kasir|struk)\b/i.test(line),
    ) ?? "";

  return { toko: tokoLine.slice(0, 80), total, items };
}

/** Perkecil foto (sisi terpanjang 2000px) dan ubah ke JPEG base64. */
async function toJpegBase64(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
}

type AiReceipt = {
  adalah_struk: boolean;
  toko: string | null;
  tanggal_struk: string | null;
  items: { nama: string; qty: number | null; harga: number }[];
  total: number | null;
  catatan: string[];
};

async function readWithAi(image: File): Promise<AiReceipt> {
  const { data } = await supabase.auth.getSession();
  const response = await fetch("/api/receipts/read", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
    },
    body: JSON.stringify({
      image: await toJpegBase64(image),
      mediaType: "image/jpeg",
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  return result as AiReceipt;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(";"),
    )
    .join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ReceiptsPage() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadDate, setUploadDate] = useState("");
  const [ocrStatus, setOcrStatus] = useState<string>("");
  const [ocrProgress, setOcrProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [billReceipt, setBillReceipt] = useState<Receipt | null>(null);
  const [billCategory, setBillCategory] = useState("lainnya");
  const [billDue, setBillDue] = useState("");
  const [billSelected, setBillSelected] = useState<Set<number>>(new Set());
  const [importedIndexes, setImportedIndexes] = useState<Set<number>>(
    new Set(),
  );
  const [billSaving, setBillSaving] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    toko: "",
    total: "",
    items: [],
  });

  const previewRef = useRef<string | null>(null);

  const fetchReceipts = useCallback(async () => {
    const { data, error: fetchError } = await supabase
      .from("receipts")
      .select("*")
      .order("created_at", { ascending: false });

    if (fetchError) {
      setError(describeError(fetchError));
    } else {
      setError(null);
      setReceipts((data ?? []) as Receipt[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setUploadDate(todayLocal());
      const { data, error: fetchError } = await supabase
        .from("receipts")
        .select("*")
        .order("created_at", { ascending: false });
      if (!active) return;
      if (fetchError) setError(describeError(fetchError));
      else setReceipts((data ?? []) as Receipt[]);
      setLoading(false);
    };
    load();
    return () => {
      active = false;
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const readReceipt = async (image: File) => {
    setProcessing(true);
    setOcrStatus("Membaca nota dengan AI...");
    setOcrProgress(0);
    try {
      const result = await readWithAi(image);
      if (!result.adalah_struk) {
        setOcrStatus("Gambar ini tidak terlihat seperti nota/struk.");
        return;
      }
      setDraft({
        toko: result.toko ?? "",
        total: result.total !== null ? String(Math.round(result.total)) : "",
        items: result.items.map((item) => ({
          nama:
            item.qty && item.qty !== 1 ? `${item.nama} x${item.qty}` : item.nama,
          harga: String(Math.round(item.harga)),
        })),
      });
      setNotes([
        ...(result.tanggal_struk
          ? [`Tanggal pada nota: ${result.tanggal_struk}`]
          : []),
        ...result.catatan,
      ]);
      setOcrStatus("Selesai. Periksa dan koreksi sebelum disimpan.");
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setNotes([`Pembaca AI tidak tersedia (${reason}). Memakai OCR biasa.`]);
      await runOcr(image);
    } finally {
      setProcessing(false);
    }
  };

  const runOcr = async (image: File) => {
    setProcessing(true);
    setOcrStatus("Membaca gambar...");
    setOcrProgress(0);
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("ind", 1, {
        logger: (message) => {
          if (typeof message.progress === "number") {
            setOcrProgress(Math.round(message.progress * 100));
          }
          if (message.status) {
            setOcrStatus(`OCR: ${message.status}`);
          }
        },
      });
      try {
        const result = await worker.recognize(image);
        const parsed = parseReceiptText(result.data.text ?? "");
        setDraft({
          toko: parsed.toko,
          total: parsed.total !== null ? String(parsed.total) : "",
          items: parsed.items.map((item) => ({
            nama: item.nama,
            harga: String(item.harga),
          })),
        });
        setOcrStatus("Selesai. Periksa dan koreksi sebelum disimpan.");
      } finally {
        await worker.terminate();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setOcrStatus(`OCR gagal: ${message}. Isi manual.`);
      toast.error(`OCR gagal membaca struk: ${message}`);
    } finally {
      setProcessing(false);
    }
  };

  const resetDraft = () => {
    setEditingId(null);
    setFile(null);
    setDraft({ toko: "", total: "", items: [] });
    setOcrStatus("");
    setOcrProgress(0);
    setDuplicateWarning(null);
    setNotes([]);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreviewUrl(null);
  };

  const startEdit = (receipt: Receipt) => {
    setEditingId(receipt.id);
    setFile(null);
    setUploadDate(receipt.tanggal ?? todayLocal());
    setDraft({
      toko: receipt.toko ?? "",
      total: receipt.total !== null ? String(receipt.total) : "",
      items: (receipt.items ?? []).map((item) => ({
        nama: item.nama,
        harga: String(item.harga),
      })),
    });
    setOcrStatus("Mode edit: ubah data lalu klik Perbarui Struk.");
    setOcrProgress(0);
    setNotes([]);
    setDuplicateWarning(null);
    setError(null);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setPreviewUrl(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    // Kosongkan input agar file yang sama bisa dipilih ulang.
    e.target.value = "";

    setEditingId(null);

    if (!selected.type.startsWith("image/")) {
      setError("Hanya file gambar (JPG, PNG, WEBP) yang bisa dibaca OCR.");
      return;
    }

    setError(null);
    setFile(selected);
    setUploadDate(todayLocal());
    setOcrStatus("");
    setOcrProgress(0);
    setNotes([]);
    setDraft({ toko: "", total: "", items: [] });

    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const objectUrl = URL.createObjectURL(selected);
    previewRef.current = objectUrl;
    setPreviewUrl(objectUrl);

    const duplicate = receipts.find(
      (receipt) => receipt.original_name === selected.name,
    );
    const warning = duplicate
      ? `File dengan nama sama sudah pernah diunggah (${duplicate.tanggal ?? "-"}).`
      : null;
    setDuplicateWarning(warning);
    if (warning) toast.info(warning);

    await readReceipt(selected);
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingId && !file) {
      const message = "Pilih gambar struk terlebih dahulu.";
      setError(message);
      toast.error(message);
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const items: ReceiptItem[] = draft.items
        .map((item) => ({
          nama: item.nama.trim(),
          harga: Math.round(Number(item.harga) || 0),
        }))
        .filter((item) => item.nama.length > 0 && item.harga > 0);

      const total = parseAmount(draft.total);

      if (editingId) {
        const { error: updateError } = await supabase
          .from("receipts")
          .update({
            toko: draft.toko.trim() || null,
            total,
            items,
          })
          .eq("id", editingId);

        if (updateError) {
          const message = describeError(updateError);
          setError(message);
          toast.error(`Gagal memperbarui struk: ${message}`);
          return;
        }

        setUploadDate(todayLocal());
        resetDraft();
        toast.success("Struk berhasil diperbarui.");
        await fetchReceipts();
        return;
      }

      if (!file) return;
      const tanggal = todayLocal();
      const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, "-");
      const path = `${tanggal}/${crypto.randomUUID()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("receipts")
        .upload(path, file, { contentType: file.type, upsert: false });

      if (uploadError) {
        const message = `Upload gagal: ${uploadError.message}. Pastikan bucket "receipts" sudah dibuat.`;
        setError(message);
        toast.error(message);
        return;
      }

      const { data: userData } = await supabase.auth.getUser();

      const { error: insertError } = await supabase.from("receipts").insert({
        filename: path,
        original_name: file.name,
        url: path,
        tanggal,
        toko: draft.toko.trim() || null,
        total,
        items,
        bulan: tanggal.slice(0, 7),
        pengunggah: userData.user?.id ?? null,
      });

      if (insertError) {
        await supabase.storage.from("receipts").remove([path]);
        const message = describeError(insertError);
        setError(message);
        toast.error(`Gagal menyimpan struk: ${message}`);
        return;
      }

      setUploadDate(todayLocal());
      resetDraft();
      toast.success("Struk berhasil disimpan.");
      await fetchReceipts();
    } finally {
      setSaving(false);
    }
  };

  const openFile = async (receipt: Receipt) => {
    const { data, error: signError } = await supabase.storage
      .from("receipts")
      .createSignedUrl(receipt.url, 60);
    if (signError || !data?.signedUrl) {
      setError(
        `Gagal membuka file: ${signError?.message ?? "tautan tidak tersedia"}`,
      );
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const deleteReceipt = async (receipt: Receipt) => {
    if (!window.confirm("Hapus struk ini?")) return;
    const { error: deleteError } = await supabase
      .from("receipts")
      .delete()
      .eq("id", receipt.id);
    if (deleteError) {
      const message = describeError(deleteError);
      setError(message);
      toast.error(`Gagal menghapus struk: ${message}`);
      return;
    }
    await supabase.storage.from("receipts").remove([receipt.url]);
    toast.success("Struk berhasil dihapus.");
    fetchReceipts();
  };

  const openBillPanel = async (receipt: Receipt) => {
    const items = receipt.items ?? [];
    setBillReceipt(receipt);
    setBillCategory("lainnya");
    setBillDue(todayLocal());
    setBillSelected(new Set(items.map((_, index) => index)));
    setImportedIndexes(new Set());
    setError(null);

    const { data, error: fetchError } = await supabase
      .from("bills")
      .select("receipt_item_index")
      .eq("receipt_id", receipt.id);

    if (fetchError) {
      const message = describeError(fetchError);
      setError(message);
      toast.error(`Gagal memeriksa tagihan: ${message}`);
      return;
    }

    const imported = new Set(
      (data ?? [])
        .map((row) => row.receipt_item_index as number | null)
        .filter((value): value is number => typeof value === "number"),
    );
    setImportedIndexes(imported);
    setBillSelected(
      new Set(
        items.map((_, index) => index).filter((index) => !imported.has(index)),
      ),
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleBillItem = (index: number) => {
    setBillSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const importReceiptItems = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!billReceipt) return;
    const items = billReceipt.items ?? [];
    const chosen = items
      .map((item, index) => ({ item, index }))
      .filter(
        ({ index }) =>
          billSelected.has(index) && !importedIndexes.has(index),
      );

    if (chosen.length === 0) {
      const message = "Pilih minimal satu item yang belum masuk tagihan.";
      setError(message);
      toast.error(message);
      return;
    }
    if (!billDue) {
      const message = "Tanggal jatuh tempo wajib diisi.";
      setError(message);
      toast.error(message);
      return;
    }

    const month =
      billReceipt.bulan ??
      (billReceipt.tanggal
        ? billReceipt.tanggal.slice(0, 7)
        : billDue.slice(0, 7));

    const rows = chosen.map(({ item, index }) => ({
      month,
      category: billCategory,
      nominal: Math.max(0, Math.round(Number(item.harga) || 0)),
      tanggung_jawab: null,
      jatuh_tempo: billDue,
      status: "belum_bayar",
      keterangan: billReceipt.toko
        ? `${item.nama} - ${billReceipt.toko}`
        : item.nama,
      receipt_id: billReceipt.id,
      receipt_item_index: index,
    }));

    setBillSaving(true);
    const { error: insertError } = await supabase.from("bills").insert(rows);
    setBillSaving(false);

    if (insertError) {
      const message = describeError(insertError);
      setError(message);
      toast.error(`Gagal memasukkan item ke tagihan: ${message}`);
      return;
    }

    toast.success(`${rows.length} item struk berhasil masuk ke Tagihan.`);
    setBillReceipt(null);
    setBillSelected(new Set());
    setImportedIndexes(new Set());
    setError(null);
  };

  const updateItem = (index: number, patch: Partial<DraftItem>) =>
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));

  const itemsTotal = draft.items.reduce(
    (sum, item) => sum + (Number(item.harga) || 0),
    0,
  );

  const exportRows = () =>
    receipts.map((receipt) => [
      receipt.tanggal ?? "",
      receipt.bulan ?? "",
      receipt.toko ?? "",
      String(receipt.total ?? 0),
      String(receipt.items?.length ?? 0),
      (receipt.items ?? [])
        .map((item) => `${item.nama} (${item.harga})`)
        .join("; "),
      receipt.original_name,
      receipt.created_at,
    ]);

  const exportCsv = () => {
    const header = [
      "Tanggal",
      "Bulan",
      "Toko",
      "Total",
      "Jumlah Item",
      "Rincian Item",
      "Nama File",
      "Diunggah",
    ];
    downloadCsv(`data-struk-${todayLocal()}.csv`, [
      header,
      ...exportRows(),
    ]);
    toast.success("Data struk berhasil diexport ke CSV.");
  };

  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const header = [
      "Tanggal",
      "Bulan",
      "Toko",
      "Total",
      "Jumlah Item",
      "Rincian Item",
      "Nama File",
      "Diunggah",
    ];
    const sheet = XLSX.utils.aoa_to_sheet([header, ...exportRows()]);
    sheet["!cols"] = [
      { wch: 12 },
      { wch: 10 },
      { wch: 24 },
      { wch: 14 },
      { wch: 12 },
      { wch: 50 },
      { wch: 28 },
      { wch: 22 },
    ];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Struk");
    XLSX.writeFile(book, `data-struk-${todayLocal()}.xlsx`);
    toast.success("Data struk berhasil diexport ke Excel.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Struk
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cukup unggah gambar struk. Tanggal otomatis memakai hari upload,
            toko/total/item dibaca AI dan bisa dikoreksi.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={exportCsv}
            disabled={receipts.length === 0}
          >
            Export CSV
          </Button>
          <Button onClick={exportExcel} disabled={receipts.length === 0}>
            Export Excel
          </Button>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
        <h2 className="text-base font-semibold">
          {editingId ? "Edit Struk" : "Upload Struk"}
        </h2>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">
                Gambar Struk (JPG/PNG/WEBP)
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                disabled={processing || saving}
                className="block w-full cursor-pointer rounded-lg border border-input bg-card px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">
                Tanggal (otomatis hari upload)
              </span>
              <Input type="date" value={uploadDate} readOnly />
            </label>
          </div>

          {duplicateWarning && (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
              {duplicateWarning}
            </p>
          )}

          {file && (
            <p className="text-sm text-muted-foreground">
              File dipilih: {file.name}
            </p>
          )}

          {processing && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-3 text-sm"
            >
              <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <span>
                {ocrStatus || "Memproses..."}
                {ocrProgress > 0 && ` (${ocrProgress}%)`}
              </span>
            </div>
          )}

          {!processing && ocrStatus && (
            <p className="text-sm text-muted-foreground">{ocrStatus}</p>
          )}

          {notes.length > 0 && (
            <ul className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
              {notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          )}

          {previewUrl && (
            <div className="overflow-hidden rounded-lg border border-border bg-muted/40 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Pratinjau struk"
                className="mx-auto max-h-72 w-auto rounded object-contain"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">Toko</span>
              <Input
                placeholder="Nama toko"
                value={draft.toko}
                onChange={(e) =>
                  setDraft({ ...draft, toko: e.target.value })
                }
              />
            </label>

            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-muted-foreground">Total</span>
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                placeholder="0"
                value={draft.total}
                onChange={(e) =>
                  setDraft({ ...draft, total: e.target.value })
                }
              />
            </label>
          </div>

          <div className="space-y-2 text-sm">
            <span className="font-medium text-muted-foreground">Item</span>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full">
                <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="w-10 px-3 py-2 font-medium">No</th>
                    <th className="px-3 py-2 font-medium">Nama Item</th>
                    <th className="w-40 px-3 py-2 font-medium">Harga (Rp)</th>
                    <th className="w-20 px-3 py-2">
                      <span className="sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {draft.items.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-4 text-center text-muted-foreground"
                      >
                        Belum ada item.
                      </td>
                    </tr>
                  )}
                  {draft.items.map((item, index) => (
                    <tr key={index} className="border-t border-border">
                      <td className="px-3 py-2 tabular-nums">{index + 1}</td>
                      <td className="min-w-40 px-1 py-1">
                        <Input
                          aria-label={`Nama item ${index + 1}`}
                          value={item.nama}
                          onChange={(e) =>
                            updateItem(index, { nama: e.target.value })
                          }
                        />
                      </td>
                      <td className="min-w-28 px-1 py-1">
                        <Input
                          aria-label={`Harga item ${index + 1}`}
                          type="number"
                          inputMode="numeric"
                          value={item.harga}
                          onChange={(e) =>
                            updateItem(index, { harga: e.target.value })
                          }
                        />
                      </td>
                      <td className="px-3 py-1 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Hapus item ${index + 1}`}
                          onClick={() =>
                            setDraft({
                              ...draft,
                              items: draft.items.filter((_, i) => i !== index),
                            })
                          }
                        >
                          Hapus
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                {draft.items.length > 0 && (
                  <tfoot className="border-t border-border bg-muted/40 font-medium">
                    <tr>
                      <td colSpan={2} className="px-3 py-2">
                        Jumlah item
                      </td>
                      <td colSpan={2} className="px-3 py-2 tabular-nums">
                        {formatRupiah(itemsTotal)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setDraft({
                  ...draft,
                  items: [...draft.items, { nama: "", harga: "" }],
                })
              }
            >
              + Tambah item
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={(!file && !editingId) || processing || saving}
            >
              {saving
                ? "Menyimpan..."
                : editingId
                  ? "Perbarui Struk"
                  : "Simpan Struk"}
            </Button>
            {editingId && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUploadDate(todayLocal());
                  resetDraft();
                }}
                disabled={saving}
              >
                Batal
              </Button>
            )}
          </div>
        </form>
      </section>

      {billReceipt && (
        <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
          <h2 className="text-base font-semibold">
            Masukkan Item Struk ke Tagihan
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {billReceipt.toko ?? "Struk"} ·{" "}
            {billReceipt.tanggal ?? billReceipt.bulan ?? "-"}
          </p>

          <form onSubmit={importReceiptItems} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  Kategori Tagihan
                </span>
                <select
                  value={billCategory}
                  onChange={(e) => setBillCategory(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {billCategories.map((category) => (
                    <option key={category.value} value={category.value}>
                      {category.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-muted-foreground">
                  Jatuh Tempo
                </span>
                <Input
                  type="date"
                  required
                  value={billDue}
                  onChange={(e) => setBillDue(e.target.value)}
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Centang item yang masuk tagihan. Item pribadi biarkan tidak
                dicentang.
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setBillSelected(
                      new Set(
                        (billReceipt.items ?? [])
                          .map((_, index) => index)
                          .filter((index) => !importedIndexes.has(index)),
                      ),
                    )
                  }
                >
                  Pilih semua
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBillSelected(new Set())}
                >
                  Kosongkan
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="w-16 px-3 py-2 font-medium">
                      Tagihan?
                    </th>
                    <th className="px-3 py-2 font-medium">Item</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Harga
                    </th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(billReceipt.items ?? []).length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-4 text-center text-muted-foreground"
                      >
                        Struk ini tidak punya item.
                      </td>
                    </tr>
                  ) : (
                    (billReceipt.items ?? []).map((item, index) => {
                      const imported = importedIndexes.has(index);
                      const selected =
                        imported || billSelected.has(index);
                      return (
                        <tr
                          key={index}
                          className="border-t border-border"
                        >
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              aria-label={`Masukkan ${item.nama} ke tagihan`}
                              checked={selected}
                              disabled={imported}
                              onChange={() => toggleBillItem(index)}
                              className="size-4 rounded border-input accent-primary"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <p>{item.nama}</p>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatRupiah(item.harga)}
                          </td>
                          <td className="px-3 py-2">
                            {imported ? (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                                Sudah masuk tagihan
                              </span>
                            ) : selected ? (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-500/15 dark:text-blue-300">
                                Masuk tagihan
                              </span>
                            ) : (
                              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                Pribadi
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={billSaving}>
                {billSaving ? "Menyimpan..." : "Masukkan ke Tagihan"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setBillReceipt(null)}
                disabled={billSaving}
              >
                Batal
              </Button>
            </div>
          </form>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-card text-card-foreground">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Tanggal</th>
                <th className="px-4 py-3 font-medium">Toko</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Item</th>
                <th className="px-4 py-3 font-medium">Bulan</th>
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
                    Memuat struk...
                  </td>
                </tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-muted-foreground"
                  >
                    Belum ada struk tersimpan.
                  </td>
                </tr>
              ) : (
                receipts.map((receipt) => (
                  <tr
                    key={receipt.id}
                    className="border-t border-border align-middle"
                  >
                    <td className="px-4 py-3 tabular-nums">
                      {receipt.tanggal ?? "-"}
                    </td>
                    <td className="px-4 py-3">{receipt.toko ?? "-"}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatRupiah(receipt.total)}
                    </td>
                    <td className="px-4 py-3">
                      {(receipt.items?.length ?? 0) > 0 ? (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => openBillPanel(receipt)}
                            className="text-left font-medium text-primary underline-offset-2 hover:underline"
                          >
                            {receipt.items?.length} item
                          </button>
                          <ul className="max-w-56 text-xs text-muted-foreground">
                            {(receipt.items ?? []).slice(0, 3).map((item, index) => (
                              <li key={index} className="truncate">
                                {item.nama}
                              </li>
                            ))}
                            {(receipt.items?.length ?? 0) > 3 && (
                              <li>
                                +{(receipt.items?.length ?? 0) - 3} lainnya
                              </li>
                            )}
                          </ul>
                        </div>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3">{receipt.bulan ?? "-"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openBillPanel(receipt)}
                          disabled={(receipt.items?.length ?? 0) === 0}
                        >
                          Ke Tagihan
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openFile(receipt)}
                        >
                          Lihat
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => startEdit(receipt)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => deleteReceipt(receipt)}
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
