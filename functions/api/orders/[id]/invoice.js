import { qrSvg } from "../../../_lib/qr.js";

function sanitizeSpdText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\*/g, " ")
    .trim();
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildSpdPayload({ iban, amountCzk, variableSymbol, sellerName, message }) {
  const parts = [
    "SPD*1.0",
    `ACC:${sanitizeSpdText(iban).replace(/\s+/g, "")}`,
    `AM:${Number(amountCzk).toFixed(2)}`,
    "CC:CZK",
  ];
  if (variableSymbol) parts.push(`X-VS:${sanitizeSpdText(variableSymbol)}`);
 const shortName = sanitizeSpdText(String(sellerName || "").replace(/^MgA\.?\s*/i, ""))
  .slice(0, 16)
  .trim();
if (shortName) parts.push(`RN:${shortName}`);
// Optional: omit MSG: to save ~13 bytes (X-VS already carries the invoice/VS)
  return parts.join("*");
}

export async function onRequestGet(context) {
  const orderId = Number(context.params.id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return new Response("Invalid order ID", { status: 400 });
  }

  const order = await context.env.DB
    .prepare("SELECT * FROM orders WHERE id = ?")
    .bind(orderId)
    .first();

  if (!order) {
    return new Response("Order not found", { status: 404 });
  }

  const env = context.env;
  const sellerName = env.SELLER_NAME || "Sassy Liberation";
  const sellerIban = env.SELLER_IBAN || "CZ0000000000000000000000";
  const sellerIco = env.SELLER_ICO || "";
  const invoiceNumber = order.invoice_number || `INV-${order.id}`;
  const variableSymbol = order.variable_symbol || String(order.id);

  const spdPayload = buildSpdPayload({
    iban: sellerIban,
    amountCzk: order.price_czk,
    variableSymbol,
    sellerName,
    message: invoiceNumber,
  });

  let qrMarkup = `<p class="qr-box">QR unavailable: ${escapeHtml(spdPayload)}</p>`;
try {
  qrMarkup = qrSvg(spdPayload, 190);
} catch (err) {
  qrMarkup = `<p class="qr-box">QR error: ${escapeHtml(err?.message || "unknown")}<br/>${escapeHtml(spdPayload)}</p>`;
}
const formatDate = (d) =>
  new Intl.DateTimeFormat("cs-CZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);

const issueDateObj = order.created_at ? new Date(order.created_at) : new Date();
const issueDate = formatDate(issueDateObj);
const dueDate = issueDate;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Invoice ${escapeHtml(invoiceNumber)}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; color: #111; }
    .row { display: flex; justify-content: space-between; gap: 1.5rem; }
    .box { border: 1px solid #ddd; padding: 1rem; border-radius: 8px; margin-top: 1rem; }
    .qr-wrap { display: flex; align-items: center; gap: 1.25rem; flex-wrap: wrap; }
    .qr-box { font-family: monospace; font-size: 0.85rem; word-break: break-all; background: #f6f6f6; padding: 0.75rem; flex: 1; min-width: 220px; }
    @media print { .no-print { display: none; } body { margin: 0; } }
  </style>
</head>
<body>
  <div class="no-print" style="margin-bottom:1rem;">
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="row">
    <div>
      <h1>Invoice ${escapeHtml(invoiceNumber)}</h1>
      <p><strong>Issue date:</strong> ${issueDate}</p>
      <p><strong>Due date:</strong> ${dueDate}</p>
    </div>
    <div style="text-align:right;">
      <strong>${escapeHtml(sellerName)}</strong><br/>
      ${sellerIco ? `IČO: ${escapeHtml(sellerIco)}<br/>` : ""}
      IBAN: ${escapeHtml(sellerIban)}
    </div>
  </div>
  <div class="box">
    <strong>Billed to:</strong><br/>
    ${escapeHtml(order.customer_name)} (${escapeHtml(order.customer_email)})<br/>
    ${order.billing_address ? `${escapeHtml(order.billing_address)}<br/>` : ""}
    ${order.ico ? `IČO: ${escapeHtml(order.ico)} ` : ""}${order.dic ? `DIČ: ${escapeHtml(order.dic)}` : ""}
  </div>
  <div class="box">
    <p><strong>Item:</strong> ${escapeHtml(order.item_title)}</p>
    <p><strong>Amount due:</strong> ${escapeHtml(order.price_czk)} CZK</p>
    <p><strong>Variable Symbol (VS):</strong> ${escapeHtml(variableSymbol)}</p>
    <div class="qr-wrap">
      ${qrMarkup}
      <p class="qr-box">SPD QR payload: ${escapeHtml(spdPayload)}</p>
    </div>
  </div>
</body>
</html>`;

  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
