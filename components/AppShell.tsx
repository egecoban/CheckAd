"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clapperboard, House, KanbanSquare, Smartphone, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  soon?: boolean;
};

const NAV: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: "/", label: "Genel bakış", icon: House }] },
  {
    title: "Yeni kontrol",
    items: [
      { href: "/story", label: "Story", icon: Smartphone },
      { href: "/reels", label: "Reels", icon: Clapperboard },
    ],
  },
  { title: "Kampanya", items: [{ href: "/campaigns", label: "Kampanya panosu", icon: KanbanSquare }] },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The influencer's phone screen and the two-window demo page have no app chrome.
  if (pathname.startsWith("/i/") || pathname === "/demo") return <>{children}</>;

  return (
    <div className="flex min-h-screen max-lg:flex-col">
      {/* Phones and tablets: a top bar instead of the sidebar. */}
      <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-brand-100/80 bg-white/85 px-4 py-2.5 backdrop-blur-xl lg:hidden print:hidden">
        <Link href="/" className="shrink-0" aria-label="CheckAd ana sayfa">
          <Logo />
        </Link>
        <nav className="ml-auto flex items-center gap-1" aria-label="Ana menü">
          {NAV.flatMap((g) => g.items)
            .filter((item) => item.href !== "/")
            .map((item) => {
              const active = pathname === item.href || (item.href === "/campaigns" && pathname.startsWith("/campaigns/"));
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-semibold transition-colors duration-200",
                    active
                      ? "bg-brand-600 text-white"
                      : "text-ink hover:bg-brand-50",
                  )}
                >
                  <Icon className="size-4" strokeWidth={2.2} aria-hidden />
                  <span className={cn(item.href === "/campaigns" && "max-[440px]:sr-only")}>
                    {item.href === "/campaigns" ? "Kampanya" : item.label}
                  </span>
                </Link>
              );
            })}
        </nav>
      </header>

      <aside className="sticky top-0 flex h-screen w-60 max-lg:hidden shrink-0 flex-col border-r border-brand-100/80 bg-white/80 px-3 py-5 backdrop-blur-xl print:hidden">
        <Link
          href="/"
          className="mb-7 rounded-lg px-2.5 py-1"
          aria-label="CheckAd ana sayfa"
        >
          <Logo />
        </Link>

        <nav className="flex flex-1 flex-col gap-6" aria-label="Ana menü">
          {NAV.map((group, i) => (
            <div key={i} className="flex flex-col gap-0.5">
              {group.title && (
                <p className="px-3 pb-1.5 text-[13px] font-semibold text-ink-soft">
                  {group.title}
                </p>
              )}
              {group.items.map((item) => {
                const active = pathname === item.href || (item.href === "/campaigns" && pathname.startsWith("/campaigns/"));
                const Icon = item.icon;
                const body = (
                  <>
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-[10px] transition-[background-color,box-shadow,scale] duration-300 ease-out-expo",
                        active
                          ? "bg-brand-600 text-white shadow-[0_6px_14px_-6px_rgb(102_52_220/0.7)]"
                          : "bg-brand-50 text-brand-700 group-hover/nav:scale-105 group-hover/nav:bg-brand-100",
                      )}
                    >
                      <Icon
                        className="size-[17px]"
                        strokeWidth={2.2}
                        aria-hidden
                      />
                    </span>
                    <span className="flex-1">{item.label}</span>
                    {item.soon && (
                      <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-ink-soft">
                        Yakında
                      </span>
                    )}
                  </>
                );
                const base =
                  "group/nav flex items-center gap-3 rounded-xl px-2 py-1.5 text-[15px] font-semibold";
                return item.soon ? (
                  <span
                    key={item.href}
                    className={cn(base, "cursor-default text-ink-soft")}
                    aria-disabled
                  >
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
                      active
                        ? "bg-brand-50 text-brand-900"
                        : "text-ink hover:bg-brand-50/70",
                      "duration-200",
                    )}
                  >
                    {body}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="relative overflow-hidden rounded-2xl bg-brand-50 px-3.5 py-3.5 text-[13px] leading-snug text-ink-soft">
          <span className="absolute inset-x-0 top-0 h-1 bg-meta" aria-hidden />
          <p className="font-semibold text-ink">Ticari Reklam Yönetmeliği</p>
          <p>m. 23/A · 1 Ağustos 2026 değişiklikleri</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
