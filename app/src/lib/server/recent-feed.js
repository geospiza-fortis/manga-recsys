// Fetches the most recently updated manga from MangaDex, with a copy cached in
// a bucket for each 5 minute window.
const FEED_LIMIT = 100;

export class FeedError extends Error {}

function isValidFeed(data) {
  return data?.result === "ok" && Array.isArray(data.data);
}

// the start of the current 5 minute window, as YYYY-MM-DDTHH:MM
export function cacheKey(now) {
  let date = new Date(now);
  date.setUTCMinutes(Math.floor(date.getUTCMinutes() / 5) * 5, 0, 0);
  return `api/v1/feed/recent/${date.toISOString().slice(0, 16)}.json`;
}

async function fetchMostRecentManga(fetch) {
  let params = new URLSearchParams();
  params.append("order[updatedAt]", "desc");
  params.append("hasAvailableChapters", true);
  // must have a translation in english
  params.append("availableTranslatedLanguage[]", "en");
  params.append("limit", FEED_LIMIT);
  let url = `https://api.mangadex.org/manga?${params.toString()}`;
  console.log(`Fetching ${url}`);

  let resp, data;
  try {
    resp = await fetch(url);
    data = resp.ok ? await resp.json() : null;
  } catch (e) {
    throw new FeedError(`request to MangaDex failed: ${e.message}`);
  }
  if (!isValidFeed(data)) {
    throw new FeedError(`unexpected response from MangaDex (status ${resp.status})`);
  }
  return data;
}

// The bucket is a @google-cloud/storage bucket. Throws a FeedError, and caches
// nothing, if MangaDex doesn't return a usable feed.
export async function getRecentFeed({ fetch, bucket, now = new Date() }) {
  let key = cacheKey(now);
  try {
    let data = JSON.parse(await bucket.file(key).download());
    if (isValidFeed(data)) {
      console.log(`Serving cached content for ${key}`);
      return data;
    }
  } catch (e) {
    // a miss is expected once per window, anything else is worth knowing about
    if (e.code !== 404) console.warn(`Unable to read ${key} from the cache: ${e.message}`);
  }

  let data = await fetchMostRecentManga(fetch);
  try {
    await bucket.file(key).save(JSON.stringify(data));
    console.log(`Fetched and cached content for ${key}`);
  } catch (e) {
    // we already have the feed, so still serve it
    console.warn(`Unable to write ${key} to the cache: ${e.message}`);
  }
  return data;
}
