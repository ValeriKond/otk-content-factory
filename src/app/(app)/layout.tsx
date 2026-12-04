import { redirect } from "next/navigation";
import { logout, requireUser } from "@/lib/auth";
import { Sidebar } from "@/components/Sidebar";
import { getMainLogo } from "@/lib/logos";
import { recentErrorCount } from "@/lib/applog";
import { ErrorReporter } from "@/components/ErrorReporter";
import { canPublish } from "@/lib/roles";
import { db } from "@/lib/db";

/** Публикации, ждущие согласования ведущего каналы */
function reviewCount(): number {
  return (db().prepare("SELECT COUNT(*) n FROM posts WHERE status = 'review' AND enabled = 1").get() as { n: number }).n;
}

async function logoutAction() {
  "use server";
  await logout();
  redirect("/login");
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  return (
    <div className="min-h-screen lg:flex">
      <ErrorReporter />
      <Sidebar
        user={{ name: user.name, role: user.role }}
        logout={logoutAction}
        mainLogoUrl={mainLogoUrl()}
        errorCount={user.role === "admin" ? recentErrorCount() : null}
        reviewCount={canPublish(user) ? reviewCount() : 0}
      />
      <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:py-7">{children}</main>
    </div>
  );
}

/** Версия в ссылке — чтобы после смены основного логотипа браузер не показывал старый из кеша. */
function mainLogoUrl() {
  const l = getMainLogo();
  return l ? `/api/brand-logo?v=${l.id}` : null;
}
