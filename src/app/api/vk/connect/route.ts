import { currentUser } from "@/lib/auth";
import { startVkAuth } from "@/lib/vk-auth";

/** Начать подключение VK: редирект на вход VK ID (только администратор завода) */
export async function GET() {
  const user = await currentUser();
  if (!user) return new Response("Нужно войти", { status: 401 });
  if (user.role !== "admin") return new Response("Только администратор", { status: 403 });
  return Response.redirect(startVkAuth(user.id), 302);
}
