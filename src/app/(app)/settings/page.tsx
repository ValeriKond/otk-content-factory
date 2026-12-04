import Link from "next/link";
import { notFound } from "next/navigation";
import { listInvites, listTeam } from "@/lib/team";
import { TeamPanel } from "@/components/settings/TeamPanel";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listChannels, requestMetricsSync, type Platform } from "@/lib/metrics";
import { getVkToken } from "@/lib/vk-auth";
import { TG_CHANNEL, getTgBot, hasTgGateway, maxBotStatus } from "@/lib/integrations";
import { PlatformIcon } from "@/components/publish/PlatformIcon";
import { LocalTime } from "@/components/LocalTime";
import { SyncButton } from "@/components/metrics/PublicationLink";
import { DisconnectVk, TgBotForm } from "@/components/settings/SettingsControls";

type Tone = "ok" | "warn" | "off";

function Row({ label, tone, children }: { label: string; tone: Tone; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-t border-line py-3 first:border-t-0">
      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone === "ok" ? "bg-ink" : tone === "warn" ? "bg-accent" : "bg-line"}`} />
      <div className="min-w-0 flex-1">
        <div className="text-[13px]">{label}</div>
        <div className="mt-0.5 text-[12px] text-ink-2">{children}</div>
      </div>
    </div>
  );
}

function Card({ platform, title, link, children }: { platform: Platform; title: string; link: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <div className="mb-2 flex items-center gap-3">
        <PlatformIcon platform={platform} size={28} />
        <div className="min-w-0">
          <div className="text-[16px]">{title}</div>
          <a href={link} target="_blank" rel="noreferrer" className="block truncate text-[12px] text-ink-3 hover:text-ink">{link.replace("https://", "")}</a>
        </div>
      </div>
      {children}
    </section>
  );
}

async function refreshMetrics() {
  "use server";
  const u = await requireUser();
  if (u.role !== "admin") throw new Error("Только администратор");
  requestMetricsSync();
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  const { vk, tab: tabParam } = (await searchParams) as { vk?: string; tab?: string };
  const tab = tabParam === "platforms" || vk ? "platforms" : "team";
  const channels = Object.fromEntries(listChannels().map((c) => [c.platform, c]));
  const metricsRow = (p: Platform) => {
    const c = channels[p];
    if (!c) return <Row label="Сбор метрик" tone="off">канал не задан</Row>;
    if (c.last_error) return <Row label="Сбор метрик" tone={c.last_error.startsWith("⚙") ? "off" : "warn"}>{c.last_error.replace(/^⚙ /, "")}</Row>;
    return <Row label="Сбор метрик" tone="ok">работает{c.last_sync ? <>, последний сбор <LocalTime iso={c.last_sync} format="datetime" /></> : null}</Row>;
  };
  const tg = getTgBot();
  const vkToken = getVkToken();
  const vkCheckRow = db().prepare("SELECT v FROM kv WHERE k = 'vk_access_check'").get() as { v: string } | undefined;
  const vkCheck = vkCheckRow ? (JSON.parse(vkCheckRow.v) as { checks: { check: string; ok: boolean; note: string }[] }) : null;
  const vkCanPublish = !!vkCheck?.checks.every((c) => c.ok);
  const max = tab === "platforms" ? await maxBotStatus() : { ok: false, note: "" };

  return (
    <div className="max-w-[1200px]">
      <h1 className="text-[26px] font-normal">Настройки</h1>
      <div className="mt-3 flex gap-1 border-b border-line">
        {[
          ["team", "Команда"],
          ["platforms", "Площадки"],
        ].map(([k, l]) => (
          <Link key={k} href={k === "team" ? "/settings" : "/settings?tab=platforms"} className={`-mb-px border-b-2 px-3 py-2 text-[14px] ${tab === k ? "border-accent text-accent" : "border-transparent text-ink-2 hover:text-ink"}`}>
            {l}
          </Link>
        ))}
      </div>

      {tab === "team" ? (
        <div className="mt-5">
          <TeamPanel members={listTeam()} invites={listInvites()} meId={user.id} />
        </div>
      ) : (
      <>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <p className="text-[13px] text-ink-2">Сбор метрик и доступы для автопубликации. Ключи хранятся только на сервере и здесь не показываются.</p>
        <SyncButton action={refreshMetrics} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card platform="telegram" title="Telegram" link="https://t.me/otknews">
          {metricsRow("telegram")}
          <Row label="Автопубликация" tone={tg?.canPost && hasTgGateway() ? "ok" : tg ? "warn" : "off"}>
            {tg ? (
              <>
                {tg.username ? <>Бот @{tg.username}. </> : null}
                {tg.note}
              </>
            ) : (
              <>
                Нужен свой бот: в @BotFather → /newbot, затем добавить его администратором {TG_CHANNEL} с правом «Публикация сообщений» и вставить токен сюда.
              </>
            )}
            {!hasTgGateway() && <span className="mt-1 block text-accent">Не задан ключ Telegram-шлюза telegram.otk.su — без него завод не может обращаться к Telegram.</span>}
            <TgBotForm connected={!!tg} />
          </Row>
        </Card>

        <Card platform="vk" title="VK" link="https://vk.ru/club229108333">
          {metricsRow("vk")}
          <Row label="Автопубликация" tone={vkCanPublish ? "ok" : vkToken ? "warn" : "off"}>
            {vk && vk !== "connected" && <span className="mb-1 block text-accent">{vk}</span>}
            {vkToken && vkCheck ? (
              <ul className="space-y-0.5">
                {vkCheck.checks.map((c) => (
                  <li key={c.check} className={c.ok ? "" : "text-accent"}>
                    {c.ok ? "✓" : "✗"} {c.check}: <span className="break-all">{c.note}</span>
                  </li>
                ))}
                <li className="text-ink-3">Подключено <LocalTime iso={vkToken.at} format="datetime" /></li>
              </ul>
            ) : (
              <>
                Проверено 24.11: приложение VK ID выдаёт только «общую информацию» — доступов «Видео» и «Стена» нет, а загрузка видео в VK работает
                только с ними. Нужен запрос в поддержку VK на расширенные доступы для приложения «Контент-завод ОТК» (ID 54918999). До этого VK — вручную со ссылкой.
              </>
            )}
            <div className="mt-2 flex items-center gap-3">
              <a href="/api/vk/connect" className="btn-secondary inline-flex h-9 items-center px-3 text-[12px]">{vkToken ? "Переподключить VK" : "Подключить VK"}</a>
              {vkToken && <DisconnectVk />}
            </div>
          </Row>
        </Card>

        <Card platform="max" title="MAX" link="https://max.ru/id7726458040_biz">
          {metricsRow("max")}
          <Row label="Автопубликация" tone={max.ok ? "ok" : "warn"}>{max.note}. Включим вместе с остальными, когда решите публиковать автоматически.</Row>
        </Card>

        <Card platform="youtube" title="YouTube" link="https://www.youtube.com/@OTK_SB">
          {metricsRow("youtube")}
          <Row label="Автопубликация" tone="off">Скоро. Пока выкладка вручную со ссылкой — ролик сразу связывается с метриками.</Row>
        </Card>

        <Card platform="rutube" title="Rutube" link="https://rutube.ru/channel/43348801/">
          {metricsRow("rutube")}
          <Row label="Автопубликация" tone="off">Скоро. Публичного API загрузки у Rutube нет — пока выкладка вручную со ссылкой.</Row>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}
