export async function onRequestGet(context) {
  const orderId = context.params.id;
  return new Response(`Invoice route works for order ID: ${orderId}`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
