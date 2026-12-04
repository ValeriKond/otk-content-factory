import { redirect } from "next/navigation";
import { currentUser, login } from "@/lib/auth";
import { BrandMark } from "@/components/icons";
import { getMainLogo } from "@/lib/logos";

async function loginAction(formData: FormData) {
  "use server";
  const ok = await login(String(formData.get("login") ?? ""), String(formData.get("password") ?? ""));
  redirect(ok ? "/videos" : "/login?error=1");
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await currentUser()) redirect("/videos");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={loginAction} className="card w-full max-w-[380px] p-8">
        <BrandMark mainLogoUrl={getMainLogo() ? `/api/brand-logo?v=${getMainLogo()!.id}` : null} />
        <div className="mt-1 text-[12px] text-ink-2">Контент-завод</div>
        <h1 className="mt-8 text-[22px] font-normal">Вход</h1>
        <label className="label mt-6" htmlFor="login">Логин</label>
        <input id="login" name="login" className="input" autoComplete="username" required />
        <label className="label mt-4" htmlFor="password">Пароль</label>
        <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
        {error && <p className="mt-3 text-[13px] text-accent">Неверный логин или пароль</p>}
        <button className="btn-primary mt-6 w-full">Войти</button>
      </form>
    </main>
  );
}
