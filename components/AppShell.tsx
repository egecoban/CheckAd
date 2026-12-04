"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, House, Smartphone, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; icon: LucideIcon; soon?: boolean };

const NAV: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: "/", label: "Genel bakış", icon: House }] },
  {
    title: "Yeni kontrol",
    items: [
      { href: "/story", label: "Story", icon: Smartphone },
      { href: "/reels", label: "Reels", icon: Clapperboard, soon: true },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-blue-100 bg-card px-3 py-5">
        <Link href="/" className="mb-7 rounded-lg px-2.5 py-1" aria-label="CheckAd ana sayfa">
          <Logo />
        </Link>

        <nav className="flex flex-1 flex-col gap-6" aria-label="Ana menü">
          {NAV.map((group, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              {group.title && (
                <p className="px-3 pb-1.5 text-[13px] font-semibold text-ink-soft">{group.title}</p>
              )}
              {group.items.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                const body = (
                  <>
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-full transition-colors",
                        active ? "bg-blue-400 text-white" : "bg-blue-50 text-blue-700",
                      )}
                    >
                      <Icon className="size-[17px]" strokeWidth={2.2} aria-hidden />
                    </span>
                    <span className="flex-1">{item.label}</span>
                    {item.soon && (
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-ink-soft">
                        Yakında
                      </span>
                    )}
                  </>
                );
                const base = "flex items-center gap-3 rounded-lg px-2 py-1.5 text-[15px] font-semibold";
                return item.soon ? (
                  <span key={item.href} className={cn(base, "cursor-default text-ink-soft")} aria-disabled>
                    {body}
                  </span>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      base,
                      "transition-colors",
                      active ? "bg-blue-50 text-blue-900" : "text-ink hover:bg-blue-50/70",
                    )}
                  >
                    {body}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="rounded-xl bg-blue-50 px-3 py-3 text-[13px] leading-snug text-ink-soft">
          <p className="font-semibold text-ink">Ticari Reklam Yönetmeliği</p>
          <p>m. 23/A · 1 Ağustos 2026 değişiklikleri</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
