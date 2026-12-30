"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "../../lib/utils";
import { useIsAdmin } from "../../lib/use-is-admin";

const tabs = [
  { href: "/", label: "Beranda" },
  { href: "/bills", label: "Tagihan Bulanan" },
  { href: "/receipts", label: "Struk" },
  { href: "/assets", label: "Aset", adminOnly: true },
  { href: "/rentals", label: "Sewa", adminOnly: true },
  { href: "/heirs", label: "Bagi Hasil" },
  { href: "/reports", label: "Laporan" },
];

export default function NavigationTabs() {
  const pathname = usePathname();
  const { isAdmin } = useIsAdmin();
  const visibleTabs = tabs.filter((tab) => !tab.adminOnly || isAdmin);

  return (
    <nav
      aria-label="Navigasi utama"
      className="flex gap-1 overflow-x-auto border-b border-border pb-px"
    >
      {visibleTabs.map((tab) => {
        const active =
          tab.href === "/"
            ? pathname === "/"
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
