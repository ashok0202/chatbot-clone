import { NextResponse } from "next/server";
import { loadChat } from "@/src/prisma/chat";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("chat")?.trim();

  if (!id || id.length > 128) {
    return NextResponse.json(
      { error: "Missing or invalid chat id." },
      { status: 400 }
    );
  }

  try {
    const messages = await loadChat(id);
    return NextResponse.json({ messages });
  } catch (error) {
    console.error(`[messages] failed to load chat ${id}:`, error);
    return NextResponse.json(
      { error: "Failed to load messages." },
      { status: 500 }
    );
  }
}
