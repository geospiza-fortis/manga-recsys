import assert from "node:assert/strict";
import { test } from "node:test";
import { FeedError, cacheKey, getRecentFeed } from "./recent-feed.js";

const now = new Date("2026-01-02T03:14:59Z");
const key = "api/v1/feed/recent/2026-01-02T03:10.json";
const feed = { result: "ok", response: "collection", data: [{ id: "a" }] };

function fakeBucket(objects = {}, { failSave = false } = {}) {
  return {
    objects,
    file: (name) => ({
      async download() {
        if (!(name in objects)) throw Object.assign(new Error("No such object"), { code: 404 });
        return [Buffer.from(objects[name])];
      },
      async save(content) {
        if (failSave) throw new Error("denied");
        objects[name] = content;
      }
    })
  };
}

const respond = (body, init) => async () => new Response(body, init);
const unreachable = async () => assert.fail("should not fetch");

test("uses one key for each 5 minute window", () => {
  assert.equal(cacheKey(now), key);
  assert.notEqual(cacheKey(new Date("2026-01-02T03:15:00Z")), key);
});

test("serves the cached feed without fetching", async () => {
  let bucket = fakeBucket({ [key]: JSON.stringify(feed) });
  assert.deepEqual(await getRecentFeed({ fetch: unreachable, bucket, now }), feed);
});

test("fetches and caches on a miss", async () => {
  let bucket = fakeBucket();
  assert.deepEqual(
    await getRecentFeed({ fetch: respond(JSON.stringify(feed)), bucket, now }),
    feed
  );
  assert.deepEqual(JSON.parse(bucket.objects[key]), feed);
});

test("does not cache failures", async () => {
  let error = JSON.stringify({ result: "error", errors: [] });
  for (let fetch of [
    respond(error, { status: 503 }),
    respond(JSON.stringify(feed), { status: 500 }),
    respond(error),
    respond("<html>"),
    respond("null"),
    async () => {
      throw new TypeError("network");
    }
  ]) {
    let bucket = fakeBucket();
    await assert.rejects(getRecentFeed({ fetch, bucket, now }), FeedError);
    assert.deepEqual(bucket.objects, {});
  }
});

test("replaces a failure that was already cached", async () => {
  let bucket = fakeBucket({ [key]: JSON.stringify({ result: "error" }) });
  await getRecentFeed({ fetch: respond(JSON.stringify(feed)), bucket, now });
  assert.deepEqual(JSON.parse(bucket.objects[key]), feed);
});

test("still serves the feed when the cache can't be written", async () => {
  let bucket = fakeBucket({}, { failSave: true });
  assert.deepEqual(
    await getRecentFeed({ fetch: respond(JSON.stringify(feed)), bucket, now }),
    feed
  );
});
