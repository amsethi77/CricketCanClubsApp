/*
 * Nov 29 2026 (Dhruvika: "This share feature is nice but again it's not added in other scorecards. It should be
 * consistent in other pages as well"): one Share button for every public page - uploaded scorecards, player pages,
 * rankings, records search, scorecards list, clubs, fixtures and leagues - same look and behaviour as the match
 * page's Share (README "Share button on every public page").
 *
 * Any button with data-share shares the page's link: the phone's share sheet (WhatsApp...) where there is one,
 * else the link is copied. data-share-url / data-share-title override the link and title. The page's filters
 * (?season=, ?q=...) are kept so the other person sees the same thing; the #tab is dropped.
 */
(() => {
  if (window.CricketClubAppShare) return;
  const LABEL = "🔗 Share";

  function shareUrl(button) {
    const given = button.getAttribute("data-share-url");
    if (given) return new URL(given, window.location.origin).toString();
    return window.location.origin + window.location.pathname + window.location.search;
  }

  async function share(button) {
    const url = shareUrl(button);
    const title = button.getAttribute("data-share-title") || document.title || "Cricket Canada Clubs";
    try {
      if (navigator.share) {
        await navigator.share({ title, text: title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      button.textContent = "✅ Link copied";
    } catch (e) {
      if (e && e.name === "AbortError") return;
      window.prompt("Copy this link:", url);
    }
    setTimeout(() => (button.textContent = LABEL), 2500);
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-share]");
    if (!button) return;
    event.preventDefault();
    share(button);
  });

  window.CricketClubAppShare = {
    // Markup for pages that draw their header with JavaScript (scorecard.js, player_public.js)
    button(extraClass = "") {
      return `<button type="button" class="cc-share${extraClass ? ` ${extraClass}` : ""}" data-share>${LABEL}</button>`;
    },
  };
})();
