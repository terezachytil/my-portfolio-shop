export async function onRequestGet({ env }) {
  const { results } = await env.DB
    .prepare("SELECT * FROM orders ORDER BY id DESC")
    .all();
  return Response.json({ orders: results });
}

export async function onRequestPost({ request, env }) {
  const body = await request.json();
  const customer_name = String(body.customer_name || "").trim();
  const customer_email = String(body.customer_email || "").trim();
  const item_title = String(body.item_title || "").trim();
  const price_czk = Number(body.price_czk || 0);
  const note = String(body.note || "").trim();

  if (!customer_name || !customer_email || !item_title || price_czk <= 0) {
    return new Response("Missing or invalid order fields", { status: 400 });
  }

 const result = await env.DB
    .prepare(
      "INSERT INTO orders (customer_name, customer_email, item_title, price_czk, note) VALUES (?1, ?2, ?3, ?4, ?5)"
    )
    .bind(customer_name, customer_email, item_title, price_czk, note)
    .run();const orderId = result.meta.last_row_id;
  const year = new Date().getFullYear();
  const invoiceNumber = `${year}${String(orderId).padStart(4, "0")}`;
  const variableSymbol = invoiceNumber;

  await env.DB
    .prepare(
      "UPDATE orders SET invoice_number = ?1, variable_symbol = ?2 WHERE id = ?3"
    )
    .bind(invoiceNumber, variableSymbol, orderId)
    .run();

  return Response.json(
    {
      ok: true,
      id: orderId,
      invoice_number: invoiceNumber,
      variable_symbol: variableSymbol,
      invoice_url: `/api/orders/${orderId}/invoice`,
    },
    { status: 201 }
  );
}
}
