# ColdCraft AI — Generative Cold Email Writer (Local Ollama + Node.js)

A full-stack generative AI cold email studio built with **Node.js**, **Express**, vanilla **HTML/CSS/JS**, and **local LLMs via Ollama** (no cloud API key required).

## Quick Launch (Windows)

Double-click **`start-app.bat`** to start the server and open `http://localhost:3000` automatically.

Or run via terminal:

```bash
cd cold-email-writer
npm install
npm start
```

## Features

- **Local LLM Powered (Ollama)**: Connects to `http://localhost:11434` (`/api/tags` & `/api/chat`) to auto-discover installed models (`llama3.2`, `mistral`, `gemma3`, `qwen2.5`, etc.).
- **Copywriting Frameworks**: Generate 1–3 distinct email variants using **PAS**, **AIDA**, **BAB**, **QVC**, or **Direct & Punchy** strategies, plus an optional **3-day follow-up email**.
- **1-Click AI Refinement**: Make drafts shorter, warmer, more direct, remove spam triggers, sharpen the CTA, generate 5 alternative subject lines, or apply custom editing instructions.
- **Live Quality & Deliverability Scorecard**: Real-time deterministic checks for word count, reading time, subject length, CTA clarity, personalization usage, and spam-trigger word detection.
- **Offline Demo Preview Mode**: Lets you preview the full generation, refinement, and scorecard workflow even when Ollama is not running locally.
- **History & Export**: Save drafts to `localStorage`, copy formatted emails, open in your default mail client (`mailto:`), or export sequences as `.md`.

## Running Tests

```bash
npm test
```
