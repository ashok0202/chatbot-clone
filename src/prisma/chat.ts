import { and } from "@prisma/orm-postgres/orm-client";
import type { JsonValue } from "@prisma/orm-postgres/target/codec-types";
import type { UIMessage } from "ai";
import { db } from "./db";

export interface ChatSessionSummary {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

function extractTextFromParts(parts: UIMessage["parts"]): string {
  return parts
    .filter((part): part is Extract<UIMessage["parts"][number], { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join(" ")
    .trim();
}

/**
 * Persists a chat session and all of its messages inside a single transaction.
 * Repeated calls upsert by session ID and message ID so messages are never duplicated.
 */
export async function saveChat(id: string, messages: UIMessage[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.orm.public.Session.upsert({
      create: { id },
      update: { updatedAt: new Date().toISOString() },
      conflictOn: { id },
    });

    let position = 0;
    for (const message of messages) {
      if (message.role !== "user" && message.role !== "assistant") {
        continue;
      }

      await tx.orm.public.Message.upsert({
        create: {
          id: message.id,
          sessionId: id,
          role: message.role,
          parts: message.parts as JsonValue,
          position,
        },
        update: {
          role: message.role,
          parts: message.parts as JsonValue,
          position,
        },
        conflictOn: { id: message.id },
      });

      position += 1;
    }

    await tx.orm.public.Message.where((m) =>
      and(m.sessionId.eq(id), m.position.gte(position))
    ).deleteAll();
  });
}

/**
 * Loads all messages for a chat session ordered by ascending position.
 * Returns an empty array if the session does not exist yet.
 */
export async function loadChat(id: string): Promise<UIMessage[]> {
  const session = await db.orm.public.Session.select("id")
    .where({ id })
    .include("messages", (m) =>
      m.select("id", "role", "parts").orderBy((msg) => msg.position.asc())
    )
    .first();

  if (!session) {
    return [];
  }

  return session.messages.map((row) => ({
    id: row.id,
    role: row.role,
    parts: row.parts as UIMessage["parts"],
  }));
}

/**
 * Lists recent chat sessions ordered by most recently updated.
 */
export async function listSessions(limit = 30): Promise<ChatSessionSummary[]> {
  const sessions = await db.orm.public.Session.select(
    "id",
    "createdAt",
    "updatedAt"
  )
    .include("messages", (m) =>
      m
        .select("id", "role", "parts", "position")
        .orderBy((msg) => msg.position.asc())
    )
    .orderBy((s) => s.updatedAt.desc())
    .limit(limit)
    .all();

  return sessions.map((session) => {
    const firstUserMessage = session.messages.find((m) => m.role === "user");
    const rawPreview = firstUserMessage
      ? extractTextFromParts(firstUserMessage.parts as UIMessage["parts"])
      : "";
    const title =
      rawPreview.length > 48
        ? `${rawPreview.slice(0, 48).trimEnd()}...`
        : rawPreview || "New conversation";

    return {
      id: session.id,
      title,
      messageCount: session.messages.length,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    };
  });
}

/**
 * Deletes a chat session and cascades to its messages.
 */
export async function deleteSession(id: string): Promise<boolean> {
  const deleted = await db.orm.public.Session.where({ id }).delete();
  return deleted !== null;
}
