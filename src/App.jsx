import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { calculateOrderPreview, isValidSymbol } from "./domain.js";

const initialWatchlist = ["AAPL", "NVDA", "MSFT", "TSLA"];
const saved = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
};
const money = (value) => Number.isFinite(Number(value)) ? Number(value).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—";
const timeAgo = (date) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
};

function App() {
  const [watchlist, setWatchlist] = useState(() => saved("marketminder-watchlist", initialWatchlist));
  const [symbol, setSymbol] = useState("AAPL");
  const [quote, setQuote] = useState(null);
  const [candles, setCandles] = useState([]);
  const [marketState, setMarketState] = useState("loading");
  const [marketError, setMarketError] = useState("");
  const [tutorStatus, setTutorStatus] = useState({ checking: true, available: false, model: "llama3.2", reason: "" });
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState("");
  const [side, setSide] = useState("buy");
  const [orderType, setOrderType] = useState("market");
  const [quantity, setQuantity] = useState("1");
  const [limitPrice, setLimitPrice] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orders, setOrders] = useState(() => saved("marketminder-paper-orders", []));
  const [tickerInput, setTickerInput] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  const marketRequest = useRef(0);

  const loadMarket = useCallback(async (selectedSymbol) => {
    const requestId = ++marketRequest.current;
    setMarketState("loading");
    setMarketError("");
    setQuote(null);
    setCandles([]);
    try {
      const [quoteResponse, candleResponse] = await Promise.all([
        fetch(`/api/market/${encodeURIComponent(selectedSymbol)}`),
        fetch(`/api/market/${encodeURIComponent(selectedSymbol)}/candles`),
      ]);
      const quoteData = await quoteResponse.json();
      const candleData = await candleResponse.json();
      if (requestId !== marketRequest.current) return;
      if (!quoteResponse.ok) throw new Error(quoteData.error || "Quote unavailable.");
      setQuote(quoteData);
      setCandles(candleResponse.ok ? candleData.candles : []);
      setMarketState("ready");
      if (!candleResponse.ok) setMarketError(candleData.error || "Chart history is unavailable.");
    } catch (error) {
      if (requestId !== marketRequest.current) return;
      setQuote(null);
      setCandles([]);
      setMarketState("error");
      setMarketError(error.message || "Market data could not be loaded.");
    }
  }, []);

  const checkTutor = useCallback(async () => {
    setTutorStatus((status) => ({ ...status, checking: true }));
    try {
      const response = await fetch("/api/tutor/status");
      const data = await response.json();
      setTutorStatus({ ...data, checking: false });
    } catch {
      setTutorStatus({ checking: false, available: false, model: "llama3.2", reason: "Local tutor status could not be checked." });
    }
  }, []);

  useEffect(() => { loadMarket(symbol); }, [symbol, loadMarket]);
  useEffect(() => {
    const timer = window.setInterval(() => loadMarket(symbol), 60000);
    return () => window.clearInterval(timer);
  }, [symbol, loadMarket]);
  useEffect(() => { checkTutor(); }, [checkTutor]);
  useEffect(() => { localStorage.setItem("marketminder-watchlist", JSON.stringify(watchlist)); }, [watchlist]);
  useEffect(() => { localStorage.setItem("marketminder-paper-orders", JSON.stringify(orders)); }, [orders]);

  const preview = useMemo(() => {
    try {
      return calculateOrderPreview({ side, orderType, quantity, limitPrice, marketPrice: quote?.price });
    } catch {
      return null;
    }
  }, [side, orderType, quantity, limitPrice, quote]);

  async function sendMessage(event) {
    event.preventDefault();
    const text = prompt.trim();
    if (!text || !tutorStatus.available || chatBusy) return;
    setPrompt("");
    setChatError("");
    setMessages((items) => [...items, { role: "user", text }]);
    setChatBusy(true);
    try {
      const response = await fetch("/api/tutor/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The local tutor could not answer.");
      setMessages((items) => [...items, { role: "assistant", text: data.reply }]);
    } catch (error) {
      setChatError(error.message || "The local tutor could not answer.");
    } finally {
      setChatBusy(false);
    }
  }

  function addTicker(event) {
    event.preventDefault();
    const next = tickerInput.trim().toUpperCase();
    if (isValidSymbol(next) && !watchlist.includes(next)) setWatchlist((items) => [...items, next]);
    setTickerInput("");
  }

  function placePaperOrder(event) {
    event.preventDefault();
    setOrderError("");
    try {
      const calculated = calculateOrderPreview({ side, orderType, quantity, limitPrice, marketPrice: quote?.price });
      const order = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        symbol,
        side,
        orderType,
        quantity: Number(quantity),
        price: calculated.price,
        total: calculated.estimatedTotal,
        createdAt: new Date().toISOString(),
      };
      setOrders((items) => [order, ...items].slice(0, 20));
      setQuantity("1");
    } catch (error) {
      setOrderError(error.message);
    }
  }

  const candleLow = candles.length ? Math.min(...candles.map((item) => item.close)) : 0;
  const candleRange = candles.length ? Math.max(...candles.map((item) => item.close)) - candleLow || 1 : 1;
  const chartPoints = candles.length > 1
    ? candles.map((item, index) => `${(index / (candles.length - 1)) * 100},${100 - ((item.close - candleLow) / candleRange) * 82}`).join(" ")
    : "";
  const positive = (quote?.change ?? 0) >= 0;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="MarketMinder home"><span className="brand-mark">m</span><span>market<span className="brand-light">minder</span></span></a>
        <nav className="topnav"><a className="active" href="#markets">Learn & explore</a><a href="#practice">Practice</a></nav>
        <div className="local-pill"><span className="pulse-dot" /> Your learning stays local</div>
      </header>

      <section className="welcome-row">
        <div><p className="eyebrow">YOUR MARKET, MADE SIMPLE</p><h1>Learn the market, <em>at your pace.</em></h1><p className="welcome-copy">A calmer place to understand stocks, ask questions, and practice without risking real money.</p></div>
        <div className="session-card"><span className="session-icon">◷</span><div><strong>Practice mode</strong><small>Paper trading is on by default</small></div><span className="safe-label">SAFE</span></div>
      </section>

      <div className="workspace-grid">
        <aside className="panel watch-panel" id="markets">
          <div className="panel-heading"><div><p className="eyebrow">YOUR LIST</p><h2>Watchlist</h2></div><span className="count-badge">{watchlist.length}</span></div>
          <form className="add-symbol" onSubmit={addTicker}><input aria-label="Ticker symbol" maxLength="8" value={tickerInput} onChange={(event) => setTickerInput(event.target.value)} placeholder="Add ticker..." /><button aria-label="Add ticker" type="submit">+</button></form>
          <div className="watch-items">{watchlist.map((item) => <button key={item} className={`watch-item ${item === symbol ? "selected" : ""}`} onClick={() => setSymbol(item)}><span className="ticker-icon">{item.slice(0, 1)}</span><span className="ticker-name">{item}<small>{item === "AAPL" ? "Apple Inc." : item === "NVDA" ? "NVIDIA Corp." : item === "MSFT" ? "Microsoft Corp." : item === "TSLA" ? "Tesla, Inc." : "Stock"}</small></span><span className="watch-price">{item === symbol && quote ? money(quote.price) : "—"}<small className={item === symbol && positive ? "gain" : "loss"}>{item === symbol && quote ? `${positive ? "+" : ""}${Number(quote.changePercent).toFixed(2)}%` : "Select"}</small></span></button>)}</div>
          <div className="watch-foot"><span className={`provider-dot ${marketState === "ready" ? "connected" : ""}`} />{marketState === "ready" ? `Finnhub · updated ${timeAgo(quote.asOf)}` : "Market data not connected"}</div>
        </aside>

        <section className="panel market-panel">
          <div className="market-top"><div className="symbol-title"><span className="ticker-icon large">{symbol.slice(0, 1)}</span><div><p className="eyebrow">STOCK SNAPSHOT</p><h2>{symbol} <span>· US equity</span></h2></div></div><button className="refresh-btn" onClick={() => loadMarket(symbol)} aria-label="Refresh market data">↻ <span>Refresh</span></button></div>
          {marketState === "ready" ? <>
            <div className="price-row"><strong>{money(quote.price)}</strong><span className={`change-chip ${positive ? "up" : "down"}`}>{positive ? "↗" : "↘"} {positive ? "+" : ""}{Number(quote.change).toFixed(2)} ({Number(quote.changePercent).toFixed(2)}%)</span></div>
            <div className="market-meta"><span>Previous close <b>{money(quote.previousClose)}</b></span><span>Day range <b>{money(quote.low)} — {money(quote.high)}</b></span></div>
            <div className="chart-area"><div className="chart-caption"><span>Last 24 hours</span><span>5-minute intervals · Finnhub</span></div>{chartPoints ? <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${symbol} intraday price chart`}><defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#278469" stopOpacity=".17" /><stop offset="100%" stopColor="#278469" stopOpacity="0" /></linearGradient></defs><polygon points={`0,100 ${chartPoints} 100,100`} fill="url(#chartFill)" /><polyline points={chartPoints} fill="none" stroke="#278469" strokeWidth="1.25" vectorEffect="non-scaling-stroke" /></svg> : <div className="chart-empty">Price history isn’t available right now.</div>}</div>
            <p className="freshness">Last trade: {new Date(quote.asOf).toLocaleString()} · Provider: {quote.provider} · refreshes every minute</p>
          </> : <div className={`market-empty ${marketState}`}><span className="empty-icon">{marketState === "loading" ? "◌" : "↗"}</span><strong>{marketState === "loading" ? "Checking market data..." : "Live market data is disconnected"}</strong><p>{marketState === "loading" ? "Connecting to your configured provider." : marketError}</p><button className="text-button" onClick={() => setShowSetup(true)}>How to connect market data <span>→</span></button></div>}
          {marketError && marketState === "ready" && <p className="inline-notice">{marketError}</p>}
        </section>

        <section className="panel tutor-panel" id="tutor">
          <div className="panel-heading"><div><p className="eyebrow">YOUR LOCAL AI GUIDE</p><h2>Ask the tutor</h2></div><span className={`model-state ${tutorStatus.available ? "online" : ""}`}><i />{tutorStatus.checking ? "Checking" : tutorStatus.available ? "On this device" : "Not connected"}</span></div>
          {tutorStatus.available ? <div className="tutor-chat">
            {messages.length === 0 && <div className="tutor-intro"><div className="tutor-avatar">✳</div><strong>Hey there, learner.</strong><p>I’m running on your computer. Ask me to explain an idea—no question is too basic.</p><div className="suggestions">{["What is a stock?", "Market vs. limit order", "What does risk mean?"].map((item) => <button key={item} onClick={() => setPrompt(item)}>{item}<span>↗</span></button>)}</div></div>}
            {messages.map((message, index) => <div key={`${message.role}-${index}`} className={`chat-message ${message.role}`}><span>{message.role === "user" ? "You" : "Tutor"}</span><p>{message.text}</p></div>)}
            {chatBusy && <div className="chat-message assistant"><span>Tutor</span><p className="typing">Thinking on your device…</p></div>}
            {chatError && <p className="inline-notice">{chatError}</p>}
          </div> : <div className="tutor-offline"><div className="offline-mark">✳</div><strong>Your tutor needs a local model</strong><p>{tutorStatus.checking ? "Checking whether Ollama is available…" : tutorStatus.reason}</p><button className="text-button" onClick={() => setShowSetup(true)}>Set up your local tutor <span>→</span></button></div>}
          {tutorStatus.available && <form className="chat-form" onSubmit={sendMessage}><input aria-label="Ask the tutor" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ask anything about the market..." disabled={chatBusy} /><button type="submit" disabled={!prompt.trim() || chatBusy} aria-label="Send message">↑</button></form>}
          <div className="privacy-note"><span>▣</span> {tutorStatus.available ? `Messages go to Ollama on this computer · ${tutorStatus.model}` : "Your prompts are never sent to a hosted AI."}</div>
        </section>

        <section className="panel education-panel">
          <div className="panel-heading"><div><p className="eyebrow">A LITTLE KNOWLEDGE</p><h2>Today’s building block</h2></div><span className="lesson-number">01 / 04</span></div>
          <div className="lesson-content"><div className="lesson-illustration"><span className="coin coin-one">$</span><span className="coin coin-two">↗</span><span className="spark">✳</span></div><div><span className="tag">THE BASICS</span><h3>What is a share?</h3><p>A share is a tiny piece of ownership in a company. When you buy one, you become a part-owner—though your share of the whole is usually very small.</p><a href="#tutor" onClick={() => setPrompt("Explain what a share in a company means in simple terms.")}>Ask the tutor to explain <span>→</span></a></div></div>
          <div className="lesson-footer"><span>Take it one concept at a time.</span><span className="lesson-dots"><i className="current" /><i /><i /><i /></span></div>
        </section>

        <section className="panel trade-panel" id="practice">
          <div className="panel-heading"><div><p className="eyebrow">LEARN BY DOING</p><h2>Practice a trade</h2></div><span className="paper-badge">PAPER ONLY</span></div>
          <form onSubmit={placePaperOrder}>
            <div className="segmented"><button type="button" className={side === "buy" ? "chosen buy" : ""} onClick={() => setSide("buy")}>Buy</button><button type="button" className={side === "sell" ? "chosen sell" : ""} onClick={() => setSide("sell")}>Sell</button></div>
            <label className="field-label">Ticker <span className="locked-field">{symbol} <small>from watchlist</small></span></label>
            <div className="field-row"><label className="field-label">Order type<select value={orderType} onChange={(event) => setOrderType(event.target.value)}><option value="market">Market</option><option value="limit">Limit</option></select></label><label className="field-label">Shares<input type="number" min="1" max="100000" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label></div>
            {orderType === "limit" && <label className="field-label">Limit price<input type="number" min="0.01" step="0.01" value={limitPrice} onChange={(event) => setLimitPrice(event.target.value)} placeholder="e.g. 150.00" /></label>}
            <div className="order-explainer"><span className="info-icon">i</span><p><strong>{orderType === "market" ? "Market order" : "Limit order"}</strong>{orderType === "market" ? " aims to buy or sell right away at the next available price. The final price can differ." : ` only fills at your chosen price or better. It may never fill if the market doesn't reach it.`}</p></div>
            <div className="preview-total"><span>Estimated {side === "buy" ? "cost" : "proceeds"}</span><strong>{preview ? money(preview.estimatedTotal) : "—"}</strong></div>
            <p className="risk-note">Practice only. This preview does not send an order to a broker.</p>
            {orderError && <p className="inline-notice">{orderError}</p>}
            <button type="submit" className={`practice-button ${side}`}>Preview paper {side} <span>→</span></button>
          </form>
          {orders.length > 0 && <div className="recent-orders"><div className="recent-heading"><strong>Recent practice</strong><button onClick={() => setOrders([])}>Clear</button></div>{orders.slice(0, 2).map((order) => <div className="order-row" key={order.id}><span className={`order-marker ${order.side}`} />{order.side} {order.quantity} {order.symbol}<span>{money(order.total)}</span></div>)}</div>}
        </section>
      </div>

      <footer className="disclaimer"><span>ⓘ</span><p>Learning tool, not financial advice. Quotes may be delayed or unavailable. Paper trades are simulations and do not reflect real execution, fees, or taxes.</p><button onClick={() => setShowSetup(true)}>Setup & privacy</button></footer>

      {showSetup && <div className="modal-backdrop" role="presentation" onClick={() => setShowSetup(false)}><section className="setup-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setShowSetup(false)} aria-label="Close setup guide">×</button><p className="eyebrow">GETTING STARTED</p><h2 id="setup-title">Your tools, your computer.</h2><p className="modal-lead">MarketMinder doesn’t bundle an AI model or market-data key. Connect them locally when you’re ready.</p><div className="setup-step"><span>01</span><div><strong>Market data · Finnhub</strong><p>Create a Finnhub API token, copy <code>.env.example</code> to <code>.env</code>, and set <code>FINNHUB_API_KEY</code>. Restart the app. The key stays on this server and isn’t sent to the browser.</p></div></div><div className="setup-step"><span>02</span><div><strong>Local tutor · Ollama</strong><p>Install Ollama, then run <code>ollama pull llama3.2</code>. Start Ollama and launch MarketMinder; set <code>OLLAMA_MODEL</code> if you chose a different installed model. Prompts go only to its local endpoint.</p></div></div><div className="setup-step"><span>03</span><div><strong>Practice safely</strong><p>The trade ticket creates local paper-trade records only. There is no brokerage connection or live-order capability in this app.</p></div></div><div className="modal-footnote">Never paste API tokens or other secrets into the tutor chat.</div><button className="modal-done" onClick={() => setShowSetup(false)}>Got it</button></section></div>}
    </main>
  );
}

export default App;
