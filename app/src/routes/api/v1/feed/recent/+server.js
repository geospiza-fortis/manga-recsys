/**
 * This endpoint gets the 100 most recently updated manga from the
 * api.mangadex.org/manga endpoint. Responses are cached on demand in a bucket
 * for 5 minutes, and the content is served as-is.
 */
import { Storage } from "@google-cloud/storage";
import { json } from "@sveltejs/kit";
import { FeedError, getRecentFeed } from "$lib/server/recent-feed.js";

export async function GET({ fetch }) {
  const bucket = new Storage().bucket(import.meta.env.VITE_CACHE_BUCKET);
  try {
    return json(await getRecentFeed({ fetch, bucket }));
  } catch (e) {
    if (!(e instanceof FeedError)) throw e;
    console.error(e.message);
    return json({ message: "Unable to fetch the feed from MangaDex" }, { status: 502 });
  }
}
