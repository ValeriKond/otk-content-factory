import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { env } from "@/lib/env";
import { getUser, getUserByLogin } from "@/lib/repo";
import type { Role, User } from "@/lib/types";

export const SESSION_COOKIE = "cf_session";
const SESSION_DAYS = 14;

const key = () => new TextEncoder().encode(env.sessionSecret());

export async function login(loginName: string, password: string): Promise<boolean> {
  const user = getUserByLogin(loginName.trim());
  if (!user || user.disabled || !bcrypt.compareSync(password, user.password_hash)) return false;
  await startSession(user.id);
  return true;
}

/** Сессия для пользователя (вход по паролю или сразу после регистрации по приглашению) */
export async function startSession(userId: number) {
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key());
    const u = getUser(Number(payload.uid));
    return u && !u.disabled ? u : null;
  } catch {
    return null;
  }
}

/** Для страниц и server actions: пользователь обязателен, иначе — на вход. */
export async function requireUser(roles?: Role[]): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role)) throw new Error("Недостаточно прав");
  return user;
}

/** Может ли пользователь менять сам ролик (сценарий, сцены, озвучку): автор или админ. */
export function canEditVideo(user: User, authorId: number) {
  return user.role === "admin" || user.id === authorId;
}
