<script>
  import Table from "$lib/Table.svelte";
  import { tippyMangaInfo, destroyTippy } from "$lib/tabulator.js";

  async function get_group_manga_recommendation(group_id) {
    let get = async (path) => await (await fetch(`/api/v1/${path}/${group_id}.json`)).json();
    let [recs, translated] = await Promise.all([
      get("models/group-manga/recommendations"),
      get("metadata/group_manga").catch(() => [])
    ]);
    // published recommendations can include manga the group has already translated
    let translated_ids = new Set(translated.map((d) => d.manga_id));
    return recs.filter((d) => !translated_ids.has(d.manga_id));
  }

  export let group_id;
  let table;

  let data;
  let options = {
    pagination: true,
    paginationSize: 10,
    paginationCounter: "rows",
    columns: [
      {
        title: "manga",
        field: "manga_name",
        formatter: "link",
        formatterParams: {
          urlPrefix: "https://mangadex.org/title/",
          labelField: "manga_name",
          urlField: "manga_id",
          target: "_blank"
        }
      },
      { title: "rating", field: "rating" }
    ],
    initialSort: [{ column: "rating", dir: "desc" }]
  };
  $: table && table.on("rowMouseOver", (_, row) => tippyMangaInfo(row, { placement: "bottom" }));
  $: table && table.on("rowMouseOut", (_, row) => destroyTippy(row));
  $: group_id && get_group_manga_recommendation(group_id).then((r) => (data = r));
</script>

<Table {data} {options} bind:table />
