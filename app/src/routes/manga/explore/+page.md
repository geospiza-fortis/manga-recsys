<script>
    import MangaInfoTable from "./MangaInfoTable.svelte";
    import ModelDescription from "../ModelDescription.md";
    import RecommendationGrid from "./RecommendationGrid.svelte";
    import { page } from '$app/stores'
    import { goto } from "$app/navigation";
    import { browser } from '$app/environment';
    import { onMount } from "svelte";
    import { fetchTable } from "$lib/fetch-table.js";
    let manga_info;
    let failed = false;
    let selected_id = $page.url.searchParams.get("id", null);
    $: selected_name = manga_info?.find(manga => manga.id === selected_id)?.name ?? "...";

    function mutateQueryParams(id) {
        if (id === null) return;
        let query = new URLSearchParams($page.url.searchParams.toString());
        query.set('id', id);
        history.replaceState({}, '', `${$page.url.pathname}?${query}`);
    }
    $: browser && mutateQueryParams(selected_id);

    onMount(async () => {
        try {
            manga_info = await fetchTable("manga_info_slim.json");
        } catch (e) {
            console.error(e);
            failed = true;
        }
    });
</script>

# manga explore

This section contains recommendations for manga.
See the [manga](/manga) page for more information.
See the [manga embedding plots](/manga/embedding-plots) page for plots of the manga embedding space.

## descriptions

<ModelDescription />

## available manga

Click on a row to see recommendations for that manga.

{#if manga_info}
<MangaInfoTable data={manga_info} bind:selected_id />
{:else if failed}
<p>Could not load the manga list. Try reloading the page.</p>
{:else}
<p>Loading manga...</p>
{/if}

{#if selected_id}

## manga recommendations for {selected_name}

<RecommendationGrid {selected_id} />

{/if}
