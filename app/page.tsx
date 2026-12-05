import { Suspense } from "react";
import { generateId } from "ai";
import { redirect } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";
import Chat from "./chat";

async function ChatRoute({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ chat?: string }>;
}>) {
  const { chat } = await searchParams;
  const chatId = chat?.trim();

  if (!chatId) {
    redirect(`/?chat=${generateId()}`);
  }

  return <Chat key={chatId} id={chatId} />;
}

export default function Page({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ chat?: string }>;
}>) {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          <span>Starting chat session...</span>
        </div>
      }
    >
      <ChatRoute searchParams={searchParams} />
    </Suspense>
  );
}
