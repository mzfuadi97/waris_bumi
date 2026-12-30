"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../../../supabase/config";

/** Tagihan dibagi rata ke sekian orang. */
const SHARES = 4;

type Contact = { name: string; phone: string };

type ReminderBill = {
  label: string;
  month: string;
  nominal: number;
  jatuh_tempo: string;
};

function formatRupiah(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function WaReminder({ bills }: { bills: ReminderBill[] }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data } = await supabase.auth.getSession();
      const response = await fetch("/api/wa-contacts", {
        headers: {
          Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        },
      });
      const result = await response.json();
      if (!active) return;
      if (!response.ok) setError(result.error ?? response.statusText);
      else setContacts(result.contacts);
    };
    load().catch(() => {
      if (active) setError("Gagal memuat kontak.");
    });
    return () => {
      active = false;
    };
  }, []);

  const total = bills.reduce((sum, bill) => sum + bill.nominal, 0);
  const share = Math.ceil(total / SHARES);

  const message = (name: string) =>
    [
      `Assalamu'alaikum ${name}, pengingat tagihan yang belum lunas:`,
      "",
      ...bills.map(
        (bill, index) =>
          `${index + 1}. ${bill.label} (${bill.month}): ${formatRupiah(bill.nominal)}, jatuh tempo ${bill.jatuh_tempo}`,
      ),
      "",
      `Total: ${formatRupiah(total)}`,
      `Dibagi ${SHARES}, bagian ${name}: *${formatRupiah(share)}*`,
      "",
      "Terima kasih.",
    ].join("\n");

  return (
    <section className="rounded-xl border border-border bg-card p-5 text-card-foreground">
      <h2 className="text-base font-semibold">Pengingat WhatsApp</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {bills.length === 0
          ? "Tidak ada tagihan yang belum lunas."
          : `${bills.length} tagihan belum lunas, total ${formatRupiah(total)}, dibagi ${SHARES} = ${formatRupiah(share)} per orang.`}
      </p>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      {bills.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {contacts.map((contact) => (
            <a
              key={contact.phone}
              href={`https://wa.me/${contact.phone}?text=${encodeURIComponent(message(contact.name))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Kirim WA ke {contact.name}
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
