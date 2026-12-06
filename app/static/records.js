/*
 * /records: player search. Dec 6 2026 (Dhruvika: "Player search should only show the matching player names and then
 * should allow you to click on a particular name and then it should open his profile page. Right now the search is
 * showing everything and empty search renders entire database"). Type 2+ letters -> the matching player names (with
 * their clubs and Player ID); tap a name -> his profile page (/players/<Player ID>). Empty or 1 letter -> nothing.
 * Data: GET /api/public/player-suggestions?q=&limit=25 (names only, no stats). The search stays in the address (?q=)
 * so it can be shared. README "Player search on the records page".
 */
(() => {
  const form = document.getElementById("rcForm");
  const input = document.getElementById("rcQuery");
  const results = document.getElementById("rcResults");
  const count = document.getElementById("rcCount");
  const esc = (v) => String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  let timer = 0;
  let asked = 0;
  let found = [];

  function show(items, query) {
    found = items;
    if (!query || query.length < 2) {
      results.innerHTML = "";
      count.textContent = "Enter at least two letters of a player's name.";
      return;
    }
    if (!items.length) {
      results.innerHTML = "";
      count.textContent = "No player names match this search.";
      return;
    }
    count.textContent = `${items.length} matching player${items.length === 1 ? "" : "s"} - tap a name to open the profile.`;
    results.innerHTML = items
      .map(
        (p) => `<li><a class="rc-name" href="${esc(p.url)}"><strong>${esc(p.name)}</strong><small>${esc([(p.clubs || []).join(", "), p.player_id ? `Player ID ${p.player_id}` : ""].filter(Boolean).join(" · "))}</small><span aria-hidden="true">›</span></a></li>`
      )
      .join("");
  }

  async function search() {
    const query = input.value.trim();
    history.replaceState(null, "", query ? `/records?q=${encodeURIComponent(query)}` : "/records");
    const mine = ++asked;
    if (query.length < 2) return show([], query);
    count.textContent = "Searching player names…";
    try {
      const response = await fetch(`/api/public/player-suggestions?q=${encodeURIComponent(query)}&limit=25`, { headers: { Accept: "application/json" }, cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (mine !== asked) return;
      show(Array.isArray(data.results) ? data.results : [], query);
    } catch (e) {
      if (mine === asked) count.textContent = "Player search isn't available right now. Please try again.";
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(search, 220);
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearTimeout(timer);
    await search();
    // one player fits: open his profile; several: pick one from the list
    if (found.length === 1) location.href = found[0].url;
    else results.querySelector("a")?.focus();
  });

  const start = new URLSearchParams(location.search).get("q") || "";
  input.value = start;
  if (start) search();
  else show([], "");
})();
