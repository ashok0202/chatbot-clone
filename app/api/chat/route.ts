import { saveChat } from "@/src/prisma/chat";
import { google } from "@ai-sdk/google";
import {
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { NextResponse } from "next/server";

export const maxDuration = 300;

const ALLOWED_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-3-flash-preview",
]);

const DEFAULT_MODEL = "gemini-2.5-flash";

interface ChatRequestBody {
  id?: unknown;
  messages?: unknown;
  model?: unknown;
}

export async function POST(req: Request) {
  let body: ChatRequestBody;
  try {
    body = (await req.json()) as ChatRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id || id.length > 128) {
    return NextResponse.json(
      { error: "A valid chat session id is required." },
      { status: 400 },
    );
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return NextResponse.json(
      { error: "At least one message is required." },
      { status: 400 },
    );
  }

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()) {
    return NextResponse.json(
      {
        error:
          "GOOGLE_GENERATIVE_AI_API_KEY is not configured in .env. Add a Google Generative AI API key and restart the server.",
      },
      { status: 500 },
    );
  }

  const messages = body.messages as UIMessage[];
  const requestedModel =
    typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
      ? body.model
      : DEFAULT_MODEL;

  try {
    const modelMessages = await convertToModelMessages(messages);

    const result = streamText({
      model: google(requestedModel),
      system:
        "You are a helpful, accurate, and concise AI assistant. Format responses cleanly in GitHub-flavored Markdown when appropriate.",
      messages: modelMessages,
    });

    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        originalMessages: messages,
        generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
        onError: (error) => {
          console.error("[chat] stream error:", error);
          if (error instanceof Error) {
            return error.message;
          }
          return "An error occurred while generating the response.";
        },
        onEnd: async ({ messages: updatedMessages, isAborted }) => {
          try {
            if (updatedMessages.length > 0) {
              await saveChat(id, updatedMessages);
            }
          } catch (persistError) {
            console.error(
              `[chat] failed to persist chat ${id} (aborted=${isAborted}):`,
              persistError,
            );
          }
        },
      }),
    });
  } catch (error) {
    console.error("[chat] POST error:", error);
    return NextResponse.json(
      { error: "Failed to process chat request." },
      { status: 500 },
    );
  }
}
