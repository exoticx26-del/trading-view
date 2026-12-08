# MarketMinder

A beginner-friendly, local-first stock-market tutor. Explore a watchlist, view provider-sourced quotes, ask a local AI model about market concepts, and rehearse trades without placing real orders.

> **Learning tool only—not financial advice.** Market data may be delayed or unavailable. Paper trades are simulations, not predictions of real execution.

## What’s included

- A clean stock watchlist, quote snapshot, and recent price chart with the data provider and quote timestamp shown when available.
- A conversational tutor backed by an Ollama model running on your own computer. The app checks whether Ollama and the configured model are available; it does not install or start either one for you.
- A paper-only order ticket with market/limit explanations, a cost/proceeds estimate, and practice history saved in your browser.
- Local Node API routes so the Finnhub token is not exposed to browser code. No broker connection or live-order functionality is implemented.

## Requirements

- Node.js 18 or newer and npm.
- Optional: a Finnhub API token for quotes and candles.
- Optional: [Ollama](https://ollama.com/) and a model that fits your computer.

## Run locally

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env`.
3. Add a Finnhub token to `FINNHUB_API_KEY` in `.env` if you want market data. Leave it blank to see the truthful disconnected state.
4. Start the app: `npm run dev`
5. Open the local URL printed by the server (normally `http://127.0.0.1:3000`).

To enable the tutor, install and start Ollama separately, then download a model, for example:

```sh
ollama pull llama3.2
```

The app defaults to `OLLAMA_BASE_URL=http://127.0.0.1:11434` and `OLLAMA_MODEL=llama3.2`. Set those in your local `.env` to use another local Ollama endpoint or installed model. The setup panel in the app reports whether the endpoint and selected model are reachable.

For a production build, run `npm run build` and then `npm start`.

## Architecture

- **Browser:** React UI and local browser storage for the watchlist and paper-trade practice history.
- **Local server:** Express serves the UI and provides `/api/market/*` and `/api/tutor/*`. The market token is read from the server environment and is never returned to the frontend.
- **Market data:** Finnhub quote and five-minute candle endpoints, queried when a symbol is selected or refreshed. There is no fabricated quote fallback; missing configuration, provider failures, and unavailable data are surfaced in the UI.
- **Tutor:** the server forwards only the learner’s message to the configured Ollama endpoint on the local machine. No hosted LLM service is used. Portfolio details and market credentials are not included in tutor requests.
- `OLLAMA_BASE_URL` is restricted to loopback addresses (`localhost`, `127.0.0.1`, or `::1`) to prevent tutor prompts from being sent to a remote host.

## Limitations and safety

- Finnhub access, rate limits, quote freshness, and market-session behavior depend on your account and its provider plan. The displayed timestamp is the provider’s quote time; the app does not promise exchange-grade real-time delivery.
- Chart history depends on the provider returning recent candles; it can be unavailable even when a quote is available.
- Ollama and the selected model must be installed and running locally. Model output can be inaccurate; use it to learn terminology, not to make investment decisions.
- Paper trades are stored only in this browser’s local storage and do not simulate fills, holdings, fees, taxes, or slippage. Clearing browser storage removes them.
- No live execution, broker account, or autonomous trading is supported. Never put secrets in tutor messages or commit your `.env` file.

## Checks

```sh
npm test
npm run build
```
