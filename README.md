# Axel AI Writer

Personal writing assistant and **Voice Studio** trainer running as a full-stack React + Vite + Express web application, streaming responses through a server-side Gemini API proxy and exporting portable **Voice Packs** (`axel.voice-pack.v1`, `SKILL.md`, `VOICE_RULES.md`).

## Core Features

- **Writer Studio:** Rewrite, Answer, Make shorter, Fix English, Translate (with 1-tap target language chips), or Custom instructions.
- **Screenshot Replies:** Upload, drag-and-drop, or paste a screenshot to draft direct replies with Gemini vision.
- **Live Streaming & Draft History:** Responses stream token-by-token via Server-Sent Events with instant Cancel, session draft history (`Prev / Next`), 1-tap Quick Refine chips, and **Teach active voice from this draft**.
- **Voice Studio & Trainer:** Train custom voices from writing samples, tune Trait Dials (Directness, Brevity, Warmth, Formality 1–5), ban clichés, refine rules iteratively, test live in the Voice Sandbox, and import/export `.axelvoice.json`, `SKILL.md`, or `VOICE_RULES.md`.
- **Settings & Models:** Configure model routing (`Automatic`, `Gemini 4 Hydrogen`, `Gemini 3.5 Flash-Lite`), workflow defaults, and Axel's master `VOICE_RULES.md`.

## Development

```bash
npm install
npm run dev
```

Set `GEMINI_API_KEY` in the environment (see `.env.example`). The server listens on port `3000`.

## Licensing

Original project materials are protected under [LICENSE](LICENSE), [EULA.md](EULA.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
