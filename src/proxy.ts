import { NextResponse, type NextRequest } from "next/server";

/**
 * Быстрая проверка наличия сессии. Полная проверка подписи — в requireUser() на сервере.
 * Песочница превью (/sandbox) открыта: она грузится в изолированном iframe без доступа к cookie.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("cf_session");
  if (!hasSession) {
    const url = new URL("/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // api/media — подписанные ссылки (своя проверка HMAC), нужны песочнице без cookie
  matcher: ["/((?!login|invite|sandbox|api/media|_next/static|_next/image|favicon.ico|icon.png|api/brand-logo|fonts).*)"],
};
