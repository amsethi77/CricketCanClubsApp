/*
 * /scorecards/upload: captains, club admins and site admins upload a scorecard photo.
 * POST /api/scorecards/upload runs the smart checks (same photo, same match, mistakes, optional
 * Ollama check) and we then open the full digital scorecard (/scorecards/{id}?preview=1) with
 * "Looks right, publish" / "Something's wrong". README: "Scorecard uploads: checks, review and duplicates".
 */
(() => {
  const TOKEN_KEY = "cricketClubAppAuthToken";
  const form = document.getElementById("scuForm");
  const gate = document.getElementById("scuGate");
  const clubEl = document.getElementById("scuClub");
  const fileEl = document.getElementById("scuFile");
  const previewEl = document.getElementById("scuPreview");
  const dropText = document.getElementById("scuDropText");
  const seasonEl = document.getElementById("scuSeason");
  const msgEl = document.getElementById("scuMsg");
  // Nov 2 2026 (Amit): a card on two pages - an optional 2nd innings photo, joined to the same scorecard
  const file2El = document.getElementById("scuFile2");
  const preview2El = document.getElementById("scuPreview2");
  const dropText2 = document.getElementById("scuDropText2");
  const token = () => {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch (error) {
      return "";
    }
  };
  const esc = (v) =>
    String(v ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

  let reader = { label: "the photo reader", speed: "this can take a minute" };
  let readerToken = "";
  try {
    readerToken = localStorage.getItem("cricketClubAppAuthToken") || "";
  } catch (e) {
    readerToken = "";
  }
  fetch("/api/scorecards/reader", { headers: readerToken ? { "X-Auth-Token": readerToken } : {} })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      if (!data) return;
      reader = data;
      const note = document.createElement("p");
      note.className = "scu-reader";
      note.textContent = `Photos are read by: ${data.label}`;
      form.querySelector("button[type=submit]").before(note);
    })
    .catch(() => null);

  function say(text, bad) {
    msgEl.textContent = text || "";
    msgEl.classList.toggle("bad", Boolean(bad));
  }

  fileEl.addEventListener("change", () => {
    const file = fileEl.files[0];
    if (!file) return;
    dropText.textContent = `1st innings: ${file.name}`;
    if (/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      previewEl.src = URL.createObjectURL(file);
      previewEl.hidden = false;
    } else {
      previewEl.hidden = true;
    }
  });

  if (file2El) {
    file2El.addEventListener("change", () => {
      const file = file2El.files[0];
      if (!file) return;
      dropText2.textContent = `2nd innings: ${file.name}`;
      if (/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
        preview2El.src = URL.createObjectURL(file);
        preview2El.hidden = false;
      } else {
        preview2El.hidden = true;
      }
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    // Nov 6 2026 (Amit): either photo can be given on its own - only the 2nd innings page is fine too.
    const firstFile = fileEl.files[0];
    const secondFile = file2El && file2El.files[0];
    const file = firstFile || secondFile;
    if (!file) return say("Choose the 1st innings photo, the 2nd innings photo, or both.", true);
    const onlySecond = !firstFile && Boolean(secondFile);
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    // Live progress with a seconds counter, so the wait feels shorter (README "Faster photo reading").
    const started = Date.now();
    const tick = () => {
      const secs = Math.round((Date.now() - started) / 1000);
      // Nov 14 2026: the photo is only uploaded here; it is read in the background afterwards
      say(`📤 Uploading the photo… ${secs}s`);
    };
    tick();
    const timer = setInterval(tick, 1000);
    const body = new FormData();
    body.append("file", file);
    const qs = new URLSearchParams({ focus_club_id: clubEl.value || "" });
    if (seasonEl.value.trim()) qs.set("season", seasonEl.value.trim());
    const linkEl = document.getElementById("scuLink");
    if (linkEl && linkEl.value.trim()) qs.set("link_match_code", linkEl.value.trim());
    if (onlySecond) qs.set("innings_number", "2");
    const leagueEl = document.getElementById("scuLeague");
    if (leagueEl && leagueEl.value) qs.set("league_id", leagueEl.value);
    try {
      const response = await fetch(`/api/scorecards/upload?${qs}`, { method: "POST", headers: { "X-Auth-Token": token() }, body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Upload failed.");
      const previewUrl = data.preview_url || `/scorecards/${encodeURIComponent(data.upload?.id || "")}?preview=1`;
      const second = onlySecond ? null : file2El && file2El.files[0];
      if (second && data.upload?.id) {
        // the 1st photo is saved; now the 2nd innings photo (a problem here doesn't lose the 1st upload)
        const body2 = new FormData();
        body2.append("file", second);
        body2.append("innings_number", "2"); // Dec 6 2026: the 2nd box is the 2nd innings
        const response2 = await fetch(`/api/scorecards/${encodeURIComponent(data.upload.id)}/second-photo`, { method: "POST", headers: { "X-Auth-Token": token() }, body: body2 });
        const data2 = await response2.json().catch(() => ({}));
        // Dec 6 2026 (Dhruvika: "it did not read the second innings scorecard"): a refused 2nd photo (409 too) is said,
        // never dropped silently
        if (!response2.ok) {
          clearInterval(timer);
          say(`1st photo uploaded, but the 2nd innings photo wasn't added: ${data2.detail || "please try again"}. Add it from the next page.`, true);
          setTimeout(() => (location.href = previewUrl), 3500);
          return;
        }
      }
      clearInterval(timer);
      say(data.message || "Uploaded.");
      // the preview page shows "Reading…" and fills in by itself when the background reading is done
      setTimeout(() => (location.href = previewUrl), data.processing ? 2500 : 0);
    } catch (error) {
      clearInterval(timer);
      say(error.message, true);
      button.disabled = false;
    }
  });

  (async () => {
    if (!token()) {
      location.href = `/signin?next=${encodeURIComponent("/scorecards/upload")}`;
      return;
    }
    try {
      const response = await fetch("/api/auth/me", { headers: { "X-Auth-Token": token() } });
      const data = await response.json();
      const user = data.user || {};
      if (!(user.permissions || []).includes("score_matches")) {
        gate.innerHTML = "Scorecard photos are uploaded by captains and club admins. Ask your captain to upload it, or <a href=\"/scorecards\">browse scorecards</a>.";
        gate.hidden = false;
        return;
      }
      const clubs = data.visible_clubs || data.clubs || [];
      clubEl.innerHTML = clubs.map((c) => `<option value="${esc(c.id)}"${c.id === user.current_club_id ? " selected" : ""}>${esc(c.name)}</option>`).join("");
      clubEl.closest("label").hidden = clubs.length < 2;
      form.hidden = false;
    } catch (error) {
      gate.textContent = "Couldn't check your account. Please sign in again.";
      gate.hidden = false;
    }
  })();
})();


// Nov 10 2026 (Amit): leagues / series - offer the leagues the chosen club plays in. README "Leagues and series".
(function leaguePicker() {
  const clubEl = document.getElementById("scuClub");
  const leagueEl = document.getElementById("scuLeague");
  const label = document.getElementById("scuLeagueLabel");
  if (!clubEl || !leagueEl || !label) return;
  const fill = async () => {
    const data = await fetch(`/api/leagues/choices?club_id=${encodeURIComponent(clubEl.value || "")}`).then((r) => (r.ok ? r.json() : { leagues: [] })).catch(() => ({ leagues: [] }));
    const leagues = data.leagues || [];
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    leagueEl.innerHTML = `<option value="">Not a league match</option>` + leagues.map((l) => `<option value="${esc(l.id)}">${esc(l.name)}${l.season ? ` (${esc(l.season)})` : ""}</option>`).join("");
    label.hidden = !leagues.length;
  };
  clubEl.addEventListener("change", fill);
  // the club list is filled after sign-in is checked; wait for it
  let tries = 0;
  const wait = setInterval(() => {
    tries += 1;
    if (clubEl.value || tries > 40) {
      clearInterval(wait);
      fill();
    }
  }, 250);
})();
