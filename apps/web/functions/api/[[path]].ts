const WORKER_API_URL = "https://bunny-api.kaleemraffay.workers.dev";

export async function onRequest(context: { request: Request }) {
  const incoming = new URL(context.request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, WORKER_API_URL);
  return fetch(new Request(target, context.request));
}
