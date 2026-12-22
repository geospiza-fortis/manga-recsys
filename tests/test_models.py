import numpy as np
import pandas as pd
import pytest

from manga_recsys.commands.models.group_manga import drop_translated
from manga_recsys.models.manga import generate_recommendations
from manga_recsys.scrapy.manga import MangaSpider


@pytest.mark.parametrize("tied", [True, False])
def test_generate_recommendations_excludes_self(tied):
    n, k = 60, 5
    rng = np.random.default_rng(0)
    vectors = np.ones((n, 4)) if tied else rng.normal(size=(n, 4))
    df = pd.DataFrame({"id": [f"m{i}" for i in range(n)], "emb": vectors.tolist()})
    recs = generate_recommendations(df, "id", "emb", k=k, n_jobs=1, verbose=False)
    for row in recs.itertuples():
        assert row.id not in row.recommendations
        assert len(row.recommendations) == len(row.distances) == k


def test_drop_translated(spark):
    recs = spark.createDataFrame(
        [(0, 10, 0.9), (0, 11, 0.8), (0, 12, 0.7), (0, 13, 0.6), (1, 10, 0.5)],
        ["scanlation_group_idx", "manga_idx", "rating"],
    )
    translated = spark.createDataFrame(
        [(0, 10), (1, 11)], ["scanlation_group_idx", "manga_idx"]
    )
    rows = drop_translated(recs, translated, 2).collect()
    assert {(r.scanlation_group_idx, r.manga_idx) for r in rows} == {
        (0, 11),
        (0, 12),
        (1, 10),
    }


def test_manga_spider_requests_manga(tmp_path):
    path = tmp_path / "ids.csv"
    path.write_text("_id\nabc\n")
    assert MangaSpider(path=path).start_urls == ["https://api.mangadex.org/manga/abc"]
