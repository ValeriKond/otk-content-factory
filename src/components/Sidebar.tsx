"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BrandMark,
  IconChart,
  IconChevronRight,
  IconClock,
  IconFolder,
  IconGear,
  IconHelp,
  IconLogout,
  IconWarn,
  IconPlay,
  IconPlusCircle,
} from "@/components/icons";

const NAV = [
  { href: "/videos", label: "Ролики", Icon: IconPlay, ready: true },
  { href: "/queue", label: "Очередь", Icon: IconClock, ready: true },
  { href: "/metrics", label: "Метрики", Icon: IconChart, ready: true },
  { href: "/library", label: "Библиотека", Icon: IconFolder, ready: true },
  { href: "/settings", label: "Настройки", Icon: IconGear, ready: true },
  { href: "/help", label: "Помощь", Icon: IconHelp, ready: false },
];

const ROLE: Record<string, string> = { admin: "Администратор", smm: "Ведёт каналы", training: "Команда обучения" };

export function Sidebar({
  user,
  logout,
  mainLogoUrl,
  errorCount = null,
  reviewCount = 0,
}: {
  user: { name: string; role: string };
  logout: () => Promise<void>;
  mainLogoUrl: string | null;
  /** Только для админа: ошибок в журнале за сутки (null — пункт «Логи» не показывать) */
  errorCount?: number | null;
  /** Для ведущего каналы и админа: публикаций на согласовании */
  reviewCount?: number;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Закрываем меню при переходе на другую страницу
  useEffect(() => setOpen(false), [pathname]);
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
    {/* Телефон и узкие экраны: шапка с кнопкой меню */}
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-sidebar px-4 lg:hidden">
      <button className="btn h-9 w-9 border border-line p-0" aria-label="Меню" onClick={() => setOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><path d="M2 4h14M2 9h14M2 14h14" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
      <div className="min-w-0 flex-1 truncate"><BrandMark mainLogoUrl={mainLogoUrl} /></div>
      <Link href="/videos/new" className="btn-primary h-9 px-3 text-[13px]"><IconPlusCircle /> Ролик</Link>
    </header>
    {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
    <aside
      className={`fixed inset-y-0 left-0 z-50 flex h-screen w-[264px] shrink-0 flex-col border-r border-line bg-sidebar px-3 py-4 transition-transform lg:sticky lg:top-0 lg:z-auto lg:translate-x-0 ${
        open ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      <div className="px-2">
        <BrandMark mainLogoUrl={mainLogoUrl} />
        <div className="mt-1.5 text-[12px] text-ink-2">Контент-завод</div>
      </div>

      <div className="card mt-4 flex items-center gap-3 px-3 py-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-[13px] font-semibold text-white">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px]">{user.name}</div>
          <div className="text-[12px] text-ink-2">{ROLE[user.role] ?? user.role}</div>
        </div>
        <IconChevronRight className="text-ink-3" />
      </div>

      <Link href="/videos/new" className="btn-secondary mt-4 h-10 w-full">
        <IconPlusCircle /> Новый ролик
      </Link>

      <nav className="mt-3 flex flex-col gap-1">
        {NAV.filter(({ href }) => href !== "/settings" || errorCount !== null).map(({ href, label, Icon, ready }) => {
          const active = pathname.startsWith(href) && !pathname.startsWith("/videos/new");
          if (!ready) {
            return (
              <span key={href} className="flex h-10 cursor-not-allowed items-center gap-3 rounded-[8px] px-3 text-[14px] text-ink-3" title="Раздел в разработке">
                <Icon /> {label}
                <span className="ml-auto rounded-[4px] border border-line px-1.5 py-0.5 text-[10px] uppercase tracking-wide">скоро</span>
              </span>
            );
          }
          return (
            <Link
              key={href}
              href={href}
              className={`flex h-10 items-center gap-3 rounded-[8px] px-3 text-[14px] ${
                active ? "bg-accent text-white" : "text-ink-2 hover:bg-page hover:text-ink"
              }`}
            >
              <Icon /> {label}
              {href === "/queue" && reviewCount > 0 && (
                <span className={`num ml-auto rounded-[4px] px-1.5 py-0.5 text-[11px] ${active ? "bg-white text-accent" : "border border-accent text-accent"}`} title="Ждут вашего согласования">
                  {reviewCount}
                </span>
              )}
            </Link>
          );
        })}
        {errorCount !== null && (
          <Link
            href="/logs"
            className={`flex h-10 items-center gap-3 rounded-[8px] px-3 text-[14px] ${
              pathname.startsWith("/logs") ? "bg-accent text-white" : "text-ink-2 hover:bg-page hover:text-ink"
            }`}
            title="Журнал сбоев: ролики, библиотека, сбор метрик, сайт"
          >
            <IconWarn /> Логи
            {errorCount > 0 && (
              <span className={`num ml-auto rounded-[4px] px-1.5 py-0.5 text-[11px] ${pathname.startsWith("/logs") ? "bg-white text-accent" : "bg-accent text-white"}`}>
                {errorCount}
              </span>
            )}
          </Link>
        )}
      </nav>

      <form action={logout} className="mt-auto">
        <button className="btn-text w-full justify-start">
          <IconLogout /> Выйти
        </button>
      </form>
    </aside>
    </>
  );
}
