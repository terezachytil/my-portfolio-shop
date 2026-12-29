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

  await env.DB
    .prepare(
      "INSERT INTO orders (customer_name, customer_email, item_title, price_czk, note) VALUES (?1, ?2, ?3, ?4, ?5)"
    )
    .bind(customer_name, customer_email, item_title, price_czk, note)
    .run();

  return Response.json({ ok: true }, { status: 201 });
}
