
import { NextResponse } from "next/server";
import { ollama } from "@/lib/ollama";
import { google } from "@ai-sdk/google";
import { saveChat } from "@/src/prisma/chat";

import {
    convertToModelMessages,
    createIdGenerator,
    createUIMessageStreamResponse,
    streamText,
    toUIMessageStream,
    wrapLanguageModel,
    type UIMessage,
} from "ai";
export const maxDuration = 300;

const ALLOWED_MODELS = [
    "deepseek-v2:16b",
    "deepseek-v2:latest",
    "deepseek-v2-32k:latest",
    "deepseek-coder:latest",
    "codellama:latest",
    "qwen3-vl:8b",
    "mixtral:latest",
    "mistral:latest",
    "llama3:latest",
    "phi3:latest",
    "sarvam-m:latest",
    "navarasa-2:latest",
] as const;

type OllamaModel = (typeof ALLOWED_MODELS)[number];

const DEFAULT_MODEL: OllamaModel = "deepseek-v2:16b";

const SYSTEM_PROMPT =
    "You are a helpful, accurate, and concise AI assistant. " +
    "Format responses cleanly in GitHub-flavored Markdown when appropriate.";


interface ChatRequestBody {
    id?: unknown;
    messages?: unknown;
    model?: unknown;
}

function resolveModel(requestedModel?: string) {
    const provider = process.env.AI_PROVIDER?.toLowerCase();

    if (provider === "ollama") {
        const selectedModel: OllamaModel =
            ALLOWED_MODELS.includes(requestedModel as OllamaModel)
                ? (requestedModel as OllamaModel)
                : DEFAULT_MODEL;

        return wrapLanguageModel({
            model: ollama(selectedModel),
            middleware: [],
        });
    }

    if (provider === "google") {
        return google("gemini-2.5-flash");
    }

    return wrapLanguageModel({
        model: ollama(DEFAULT_MODEL),
        middleware: [],
    });
}

export async function POST(req: Request) {
    let body: ChatRequestBody;

    // Parse request body
    try {
        body = (await req.json()) as ChatRequestBody;
    } catch {
        return NextResponse.json(
            { error: "Invalid JSON request body." },
            { status: 400 },
        );
    }

    // Validate chat ID
    const id = typeof body.id === "string" ? body.id.trim() : "";

    if (!id || id.length > 128) {
        return NextResponse.json(
            { error: "A valid chat session id is required." },
            { status: 400 },
        );
    }

    // Validate messages
    if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return NextResponse.json(
            { error: "At least one message is required." },
            { status: 400 },
        );
    }

    const messages = body.messages as UIMessage[];

    try {
        // Resolve selected AI model
        const model = resolveModel(
            typeof body.model === "string" ? body.model : undefined,
        );

        // Convert UI messages into model messages
        const modelMessages = await convertToModelMessages(messages);

        // Generate AI response
        const result = streamText({
            model,
            system: SYSTEM_PROMPT,
            messages: modelMessages,
        });

        // Return streaming response
        return createUIMessageStreamResponse({
            stream: toUIMessageStream({
                stream: result.stream,
                originalMessages: messages,

                // Generate unique assistant message IDs
                generateMessageId: createIdGenerator({
                    prefix: "msg",
                    size: 16,
                }),

                // Handle streaming errors
                onError: (error) => {
                    console.error("[chat] stream error:", error);

                    return error instanceof Error
                        ? error.message
                        : "An error occurred while generating the response.";
                },

                // Persist conversation after generation
                onEnd: async ({
                    messages: updatedMessages,
                    isAborted,
                }) => {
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
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Failed to process chat request.",
            },
            { status: 500 },
        );
    }
}
