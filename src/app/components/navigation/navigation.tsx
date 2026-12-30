"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../../../supabase/config";
import { ThemeToggle } from "../ui/theme-toggle";

export default function Navigation() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (active) setUser(data.user ?? null);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ?? null);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-card/90 backdrop-blur supports-[backdrop-filter]:bg-card/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
            BM
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-semibold text-card-foreground">
              Bumi Mas
            </span>
            <span className="block text-xs text-muted-foreground">
              Pengelolaan Aset Waris
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          {user ? (
            <>
              <span className="hidden max-w-40 truncate text-sm text-muted-foreground sm:inline">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                className="h-9 rounded-lg border border-border bg-card px-3 text-sm font-medium text-card-foreground transition-colors hover:bg-muted"
              >
                Keluar
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Login Admin
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
