export function isValidSymbol(symbol) {
  return typeof symbol === "string" && /^[A-Z0-9.-]{1,8}$/.test(symbol);
}

export function calculateOrderPreview({ side, orderType, quantity, limitPrice, marketPrice }) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 100000) throw new Error("Quantity must be a whole number between 1 and 100,000.");
  if (!["buy", "sell"].includes(side)) throw new Error("Choose buy or sell.");
  if (!["market", "limit"].includes(orderType)) throw new Error("Choose a market or limit order.");
  const price = orderType === "limit" ? Number(limitPrice) : Number(marketPrice);
  if (!Number.isFinite(price) || price <= 0) throw new Error(orderType === "limit" ? "Enter a limit price above zero." : "A current market quote is required for this preview.");
  return { estimatedTotal: qty * price, price };
}
