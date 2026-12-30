import Link from "next/link";

export function AdminGate() {
  return (
    <div className="rounded-xl border border-border bg-card p-6 text-card-foreground">
      <h1 className="text-lg font-semibold">Khusus Admin</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Halaman ini hanya bisa dilihat oleh admin. Silakan login dengan akun
        admin terlebih dahulu.
      </p>
      <Link
        href="/login"
        className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Login Admin
      </Link>
    </div>
  );
}
