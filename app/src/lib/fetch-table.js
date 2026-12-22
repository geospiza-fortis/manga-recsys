// Large tables are fetched by the browser instead of in a server load function.
// The API redirects to a gzipped copy in the bucket, so the data never passes
// through the server or gets inlined into the page.
export async function fetchTable(name) {
  let resp = await fetch(`/api/v1/metadata/${name}`);
  if (!resp.ok) throw new Error(`failed to fetch ${name}: ${resp.status}`);
  return await resp.json();
}
