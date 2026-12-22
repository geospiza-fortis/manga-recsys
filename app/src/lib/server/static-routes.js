// We generate a pseudo-api for our initial directory structure in GCS. It's
// currently a mess while I play around with different models, and having this
// redirection layer (even at the cost of more requests), allows me to change
// the underlying structure without breaking the front-end.

// Single files, matched exactly.
const files = {
  "data/manga.parquet": "data/processed/2022-12-10-mangadex-manga.parquet",
  "data/chapter.parquet": "data/processed/2022-12-16-mangadex-chapter.parquet",
  "data/group.parquet": "data/processed/2022-12-17-mangadex-group.parquet",
  // only stored compressed; the old names redirect to the same files
  "data/manga.ndjson.gz": "data/raw/2022-12-10-mangadex-manga.ndjson.gz",
  "data/manga.ndjson": "data/raw/2022-12-10-mangadex-manga.ndjson.gz",
  "data/chapter.ndjson.gz": "data/raw/2022-12-16-mangadex-chapter.ndjson.gz",
  "data/chapter.ndjson": "data/raw/2022-12-16-mangadex-chapter.ndjson.gz",
  "data/group.ndjson.gz": "data/raw/2022-12-17-mangadex-group.ndjson.gz",
  "data/group.ndjson": "data/raw/2022-12-17-mangadex-group.ndjson.gz"
};

// Small files that pages load through the server with ?server=true. These only
// exist uncompressed. Anything else is always a redirect, because proxying it
// is a waste of effort for the container.
const word2vec = "data/processed/2022-12-20-recommendation-manga-tags-word2vec";
const tag_rules = "data/processed/2022-12-14-tag-rules";
const proxied_files = {
  "models/tag-rules/association_rules.json": `${tag_rules}/association_rules.json`,
  "models/tag-rules/freq_itemsets.json": `${tag_rules}/freq_itemsets.json`,
  "models/tag-rules/gephi_assoc.json": `${tag_rules}/gephi_assoc.json`,
  "models/manga-tags-word2vec/word2vec.json": `${word2vec}/word2vec.json`,
  "models/manga-tags-word2vec/tags-euclidean.json": `${word2vec}/tags-euclidean.json`,
  "models/manga-tags-word2vec/tags-hyperboloid.json": `${word2vec}/tags-hyperboloid.json`
};

// Directories, matched on whole path segments.
const directories = {
  // plots that are "static", probably should rename the data path in the future
  "data/manga-tags-plots": "data/processed/2022-12-27-recommendation-manga-plots",

  // tag rules are a type of model
  "models/tag-rules": tag_rules,

  // served compressed by default
  metadata: "data/gz/processed/2022-12-17-metadata-listing",
  // v1: data/gz/processed/2022-12-18-recommendation-group-manga
  "models/group-manga": "data/gz/processed/2022-12-19-recommendation-group-manga",
  "models/manga-tags-word2vec": "data/gz/processed/2022-12-20-recommendation-manga-tags-word2vec",
  "models/manga-tags-lsi": "data/gz/processed/2022-12-27-recommendation-manga-tags-lsi",
  "models/manga-tags-network-cosine":
    "data/gz/processed/2022-12-28-recommendation-manga-tags-network-cosine",
  "models/manga-tags-network-euclidean":
    "data/gz/processed/2022-12-28-recommendation-manga-tags-network-euclidean",
  "models/manga-tags-network-adj-cosine":
    "data/gz/processed/2022-12-28-recommendation-manga-tags-network-adj-cosine"
};

// Look up the file in the bucket for a decoded api path. Returns null if the
// path isn't part of the api, otherwise the url-encoded path in the bucket and
// whether the server is allowed to proxy it.
export function resolveStaticPath(slug) {
  if (Object.hasOwn(proxied_files, slug)) {
    return { path: proxied_files[slug], proxy: true };
  }
  if (Object.hasOwn(files, slug)) {
    return { path: files[slug], proxy: false };
  }
  for (let [key, value] of Object.entries(directories)) {
    if (!slug.startsWith(`${key}/`)) continue;
    let segments = slug.slice(key.length + 1).split("/");
    // the slug is already decoded, so an encoded "../" shows up here and would
    // otherwise climb out of the directory, or out of the bucket entirely
    if (segments.some((s) => s === "" || s === "." || s === ".." || s.includes("\\"))) {
      return null;
    }
    // encode again so that "?", "#" or a doubly encoded "%2e%2e" stay literal
    return { path: [value, ...segments.map(encodeURIComponent)].join("/"), proxy: false };
  }
  return null;
}
