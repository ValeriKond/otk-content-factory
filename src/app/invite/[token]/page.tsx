import { redirect } from "next/navigation";
import { checkInvite } from "@/lib/team";
import { ROLE_INFO } from "@/lib/roles";
import { currentUser } from "@/lib/auth";
import { InviteForm } from "./InviteForm";

export const metadata = { title: "Приглашение · Контент-завод ОТК" };

/** Регистрация по приглашению: роль задана в ссылке, человек выбирает имя, логин и пароль. */
export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  if (await currentUser()) redirect("/videos");
  const c = checkInvite(token);
  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4">
      <div className="card w-full max-w-[420px] p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.png" alt="" className="h-10 w-10" />
        <h1 className="mt-3 text-[22px] font-normal">Контент-завод ОТК</h1>
        {c.ok ? (
          <>
            <p className="mt-2 text-[13px] text-ink-2">
              Вас пригласили с ролью <span className="text-ink">«{ROLE_INFO[c.invite.role].label}»</span>: {ROLE_INFO[c.invite.role].hint.toLowerCase()}.
            </p>
            <InviteForm token={token} />
          </>
        ) : (
          <p className="mt-3 text-[13px] text-accent">{c.reason}</p>
        )}
      </div>
    </main>
  );
}
