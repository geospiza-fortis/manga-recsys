import { json } from "@sveltejs/kit";
import { resolveStaticPath } from "$lib/server/static-routes.js";

function buildUrl(path, client) {
  let base_url = import.meta.env.VITE_STATIC_HOST;
  // The nginx host is only reachable inside of the docker compose network, so
  // send the browser to localhost instead when we're running that setup.
  if (client) {
    base_url = base_url.replace("nginx", "localhost");
  }
  return `${base_url}/${path}`;
}

export async function GET({ url, params, fetch }) {
  let target = resolveStaticPath(params.slug);
  if (target === null) {
    return json({ message: "Not Found" }, { status: 404 });
  }
  // We just proxy the result, although gross, should be fairly cheap.
  if (target.proxy && url.searchParams.get("server") === "true") {
    return await fetch(buildUrl(target.path, false));
  }
  return Response.redirect(buildUrl(target.path, true), 302);
}
