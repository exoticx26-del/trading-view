import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isValidSymbol } from "./src/domain.js";

const app = express();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ollamaUrl = new URL(process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434");
if (!["127.0.0.1", "localhost", "[::1]"].includes(ollamaUrl.hostname)) {
  throw new Error("OLLAMA_BASE_URL must point to a loopback address so tutor prompts stay on this computer.");
}
const ollamaBaseUrl = ollamaUrl.toString().replace(/\/+$/, "");

app.use(express.json({ limit: "16kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/tutor/status", async (_req, res) => {
  try {
    const response = await fetch(`${ollamaBaseUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) {
      return res.json({ available: false, model: process.env.OLLAMA_MODEL || "llama3.2", reason: "Ollama did not respond successfully." });
    }
    const data = await response.json();
    const model = process.env.OLLAMA_MODEL || "llama3.2";
    const installed = (data.models || []).some((item) => item.name === model || item.name.startsWith(`${model}:`));
    return res.json({
      available: installed,
      model,
      reason: installed ? null : `Ollama is running, but ${model} is not installed.`,
    });
  } catch {
    return res.json({
      available: false,
      model: process.env.OLLAMA_MODEL || "llama3.2",
      reason: "Ollama is not reachable on this computer.",
    });
  }
});

app.post("/api/tutor/chat", async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message || message.length > 2000) {
    return res.status(400).json({ error: "Write a message up to 2,000 characters." });
  }

  try {
    const response = await fetch(`${ollamaBaseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(90000),
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || "llama3.2",
        stream: false,
        messages: [
          {
            role: "system",
            content: "You are a patient beginner stock-market tutor. Explain jargon simply, teach concepts rather than make predictions, and never give personalized financial advice or place/execute trades. Remind the learner that markets involve risk when relevant.",
          },
          { role: "user", content: message },
        ],
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      return res.status(502).json({ error: data.error || "Ollama could not answer. Check that the selected model is installed." });
    }
    return res.json({ reply: data.message?.content || "The local model returned an empty response." });
  } catch {
    return res.status(503).json({ error: "Could not reach Ollama on this computer. Check that it is running and the model is installed." });
  }
});

app.get("/api/market/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol || "").toUpperCase();
  if (!isValidSymbol(symbol)) return res.status(400).json({ error: "Use a ticker with 1–8 letters, numbers, dots, or hyphens." });
  const token = process.env.FINNHUB_API_KEY;
  if (!token) return res.status(503).json({ error: "Market data is not connected. Add a Finnhub API token to your local .env file." });

  try {
    const response = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(token)}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return res.status(502).json({ error: `Market data provider returned ${response.status}.` });
    const quote = await response.json();
    if (!quote.c || !quote.t) return res.status(404).json({ error: `No current quote is available for ${symbol}.` });
    return res.json({
      symbol,
      price: quote.c,
      change: quote.d,
      changePercent: quote.dp,
      high: quote.h,
      low: quote.l,
      previousClose: quote.pc,
      asOf: new Date(quote.t * 1000).toISOString(),
      provider: "Finnhub",
    });
  } catch {
    return res.status(502).json({ error: "Could not reach Finnhub. Check your connection and try again." });
  }
});

app.get("/api/market/:symbol/candles", async (req, res) => {
  const symbol = String(req.params.symbol || "").toUpperCase();
  if (!isValidSymbol(symbol)) return res.status(400).json({ error: "Invalid ticker symbol." });
  const token = process.env.FINNHUB_API_KEY;
  if (!token) return res.status(503).json({ error: "Market data is not connected. Add a Finnhub API token to your local .env file." });

  const to = Math.floor(Date.now() / 1000);
  const from = to - 24 * 60 * 60;
  try {
    const query = new URLSearchParams({ symbol, resolution: "5", from: String(from), to: String(to), token });
    const response = await fetch(`https://finnhub.io/api/v1/stock/candle?${query}`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return res.status(502).json({ error: `Market data provider returned ${response.status}.` });
    const data = await response.json();
    if (data.s !== "ok" || !Array.isArray(data.c)) return res.status(404).json({ error: `No recent price history is available for ${symbol}.` });
    return res.json({
      symbol,
      provider: "Finnhub",
      candles: data.c.map((close, index) => ({ time: data.t[index] * 1000, close })),
    });
  } catch {
    return res.status(502).json({ error: "Could not load chart history from Finnhub." });
  }
});

if (process.env.NODE_ENV === "production") {
  app.use(express.static(path.join(__dirname, "dist")));
  app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "dist", "index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({ server: { middlewareMode: true, hmr: { port: 3002 } } });
  app.use(vite.middlewares);
}

app.listen(port, "127.0.0.1", () => {
  console.log(`MarketMinder is available at http://127.0.0.1:${port}`);
});
