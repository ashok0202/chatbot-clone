import { connection, NextResponse } from "next/server";
import { deleteSession, listSessions } from "@/src/prisma/chat";

export async function GET() {
  await connection();
  try {
    const sessions = await listSessions();
    return NextResponse.json({ sessions });
  } catch (error) {
    console.error("[sessions] failed to list sessions:", error);
    return NextResponse.json(
      { error: "Failed to load sessions." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("chat")?.trim();
  if (!id || id.length > 128) {
    return NextResponse.json(
      { error: "Missing or invalid chat id." },
      { status: 400 }
    );
  }

  try {
    const deleted = await deleteSession(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Chat session not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error(`[sessions] failed to delete session ${id}:`, error);
    return NextResponse.json(
      { error: "Failed to delete session." },
      { status: 500 }
    );
  }
}
