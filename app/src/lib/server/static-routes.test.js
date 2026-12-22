import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveStaticPath } from "./static-routes.js";

const id = "a1c7c817-4e59-43b7-9365-09675a149a6f";

test("maps directories and files into the bucket", () => {
  assert.deepEqual(resolveStaticPath(`models/manga-tags-lsi/recommendations/${id}.json`), {
    path: `data/gz/processed/2022-12-27-recommendation-manga-tags-lsi/recommendations/${id}.json`,
    proxy: false
  });
  // the old name points at the compressed file, without doubling the suffix
  for (let name of ["data/manga.ndjson", "data/manga.ndjson.gz"]) {
    assert.equal(resolveStaticPath(name).path, "data/raw/2022-12-10-mangadex-manga.ndjson.gz");
  }
});

test("only proxies the small uncompressed files", () => {
  assert.deepEqual(resolveStaticPath("models/manga-tags-word2vec/word2vec.json"), {
    path: "data/processed/2022-12-20-recommendation-manga-tags-word2vec/word2vec.json",
    proxy: true
  });
  assert.equal(resolveStaticPath("models/tag-rules/association_rules.json").proxy, true);
  assert.equal(resolveStaticPath("models/tag-rules/other.json").proxy, false);
  assert.equal(resolveStaticPath("data/chapter.parquet").proxy, false);
  assert.equal(resolveStaticPath("metadata/manga_info_slim.json").proxy, false);
});

test("rejects paths outside of the api", () => {
  for (let slug of [
    "",
    "nonsense",
    "constructor",
    "metadata",
    "metadata/",
    "metadata-other/file.json",
    "other/metadata/file.json",
    "data/raw/file.json",
    "data/manga.parquet/extra",
    "../other-bucket/file.html",
    "metadata/../../../../other-bucket/file.html",
    "metadata/./file.json",
    "metadata//file.json",
    "metadata/..\\..\\file.json"
  ]) {
    assert.equal(resolveStaticPath(slug), null, slug);
  }
});

test("never resolves to a url outside of the mapped directory", () => {
  let base = "https://storage.example/bucket/";
  let prefix = "/bucket/data/processed/2022-12-27-recommendation-manga-plots/";
  for (let name of [
    "%2e%2e/%2e%2e/x",
    "%2e%2e%2f%2e%2e%2fx",
    "a?b=c",
    "a#b",
    "Girls' Love/a.png"
  ]) {
    let url = new URL(base + resolveStaticPath(`data/manga-tags-plots/${name}`).path);
    assert.ok(url.pathname.startsWith(prefix), url.href);
    assert.equal(decodeURIComponent(url.pathname.slice(prefix.length)), name);
    assert.equal(url.search + url.hash, "");
  }
});
