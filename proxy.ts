import { generateId } from "ai";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const chat = request.nextUrl.searchParams.get("chat")?.trim();
  if (!chat) {
    const url = request.nextUrl.clone();
    url.searchParams.set("chat", generateId());
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/",
};
