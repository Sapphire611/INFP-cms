import { NextResponse, type NextRequest } from "next/server";

import { verify } from "jsonwebtoken";

import type { JWTPayload } from "@/lib/jwt";
import { ROUTE_PERMISSIONS, SUPER_ADMIN_ONLY_ROUTES } from "@/types/permission";

function decodeToken(token: string): JWTPayload | null {
  try {
    return verify(token, process.env.JWT_SECRET ?? "") as JWTPayload;
  } catch {
    return null;
  }
}

export function authMiddleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const authToken = req.cookies.get("auth-token")?.value;
  const userInfo = req.cookies.get("user-info");

  if (!authToken || !userInfo) {
    if ((pathname.startsWith("/cms") && pathname !== "/cms/login") || pathname.startsWith("/chat/")) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
    return NextResponse.next();
  }
  if (pathname === "/login" || pathname.startsWith("/auth")) return NextResponse.redirect(new URL("/chat", req.url));
  return authenticatedRoute(req, authToken);
}
function authenticatedRoute(req: NextRequest, authToken: string) {
  const { pathname } = req.nextUrl;
  const payload = decodeToken(authToken);

  if (!payload) {
    // Invalid/expired token — clear and redirect
    const res = NextResponse.redirect(new URL("/login", req.url));
    res.cookies.delete("auth-token");
    res.cookies.delete("user-info");
    return res;
  }

  // admin bypasses all permission checks
  if (payload.userType !== "admin") {
    // 超管专属路由：不看权限，直接拦（含其子路径）
    if (SUPER_ADMIN_ONLY_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
      return NextResponse.redirect(new URL("/unauthorized", req.url));
    }

    const requiredPermission = ROUTE_PERMISSIONS[pathname];
    if (requiredPermission && !payload.permissions?.includes(requiredPermission)) {
      return NextResponse.redirect(new URL("/unauthorized", req.url));
    }
  }

  return NextResponse.next();
}
