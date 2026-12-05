# AI Chat Elements

A full-stack AI chat application built with **Next.js 16**, **Vercel AI SDK**, **AI Elements**, and **Prisma 8** (PostgreSQL). It provides a modern, streaming conversational interface with persistent chat sessions, multi-model selection, and rich Markdown rendering.

## Main Purpose & Features

- **Streaming AI Chat**: Real-time token streaming using `@ai-sdk/react` and `@ai-sdk/google` (`gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-3-flash-preview`), with an optional Ollama-compatible handler in `app/api/chat/ollams.ts`.
- **Persistent Chat History**: Conversations and message parts are stored in PostgreSQL using Prisma 8 (`@prisma/orm-postgres`), with sidebar session grouping (*Today*, *Yesterday*, *Previous 7 days*, *Older*) and session deletion.
- **Rich UI with AI Elements**: Built on `components/ai-elements/*` and `shadcn/ui`, featuring:
  - GitHub-flavored Markdown, syntax-highlighted code blocks, math, and Mermaid diagrams via `streamdown`
  - Collapsible reasoning/thinking blocks
  - Message editing, response regeneration, copy actions, and conversation export/download
  - Light and dark theme toggle
- **Type-Safe Database Contract**: Uses Prisma 8's contract-first ORM (`src/prisma/contract.prisma` → `contract.json` & `contract.d.ts`).

## Tech Stack

- **Framework**: Next.js 16 (App Router, Turbopack, `cacheComponents`) & React 19
- **AI**: Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google`, `@ai-sdk/openai-compatible`)
- **Database**: PostgreSQL (>= 15) + Prisma 8 (`@prisma/orm-postgres`)
- **Styling & UI**: Tailwind CSS v4, `shadcn/ui`, `lucide-react`, `streamdown`

## Project Structure

```text
app/
├── api/
│   ├── chat/
│   │   ├── route.ts       # Main streaming chat endpoint (Google Gemini)
│   │   └── ollams.ts      # Alternative multi-provider (Ollama / Google) handler
│   ├── messages/route.ts  # Load messages for a chat session
│   └── sessions/route.ts  # List and delete chat sessions
├── chat.tsx               # Main client chat UI
├── layout.tsx             # Root layout
└── page.tsx               # Entry route (redirects to /?chat=<id>)
components/
├── ai-elements/           # Reusable AI chat UI primitives
└── ui/                    # Base shadcn/ui components
lib/
├── ollama.ts              # OpenAI-compatible Ollama client
└── utils.ts               # Shared utilities
src/prisma/
├── contract.prisma        # Prisma 8 database contract (Session & Message)
├── chat.ts                # Transaction-safe chat persistence helpers
└── db.ts                  # Prisma Postgres client instance
```

## Prerequisites

- **Node.js** 20+
- **PostgreSQL** 15+
- A **Google Generative AI API key** ([Google AI Studio](https://aistudio.google.com/))

## How to Run

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your database URL and API key:

```bash
cp .env.example .env
```

Required variables in `.env`:
- `DATABASE_URL` — PostgreSQL connection string (e.g., `postgresql://user:password@localhost:5432/mydb`)
- `GOOGLE_GENERATIVE_AI_API_KEY` — Your Google Gemini API key

### 3. Initialize the database

Emit the Prisma contract (if needed) and initialize the PostgreSQL schema:

```bash
npm run contract:emit
npm run db:init
```

> If you already have an existing database and update `src/prisma/contract.prisma`, run `npm run contract:emit` followed by `npm run db:update`.

### 4. Start the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The app will automatically redirect to `/?chat=<id>` to start a new chat session.

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the application for production |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run contract:emit` | Emit `contract.json` and `contract.d.ts` from `src/prisma/contract.prisma` |
| `npm run db:init` | Initialize the PostgreSQL database from the Prisma contract |
| `npm run db:update` | Apply contract changes to an existing PostgreSQL database |
