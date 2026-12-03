(() => {
  const ROTATE_MS = 180000;

  const style = document.createElement("style");
  style.textContent = `
    .cc-ad-slot { width:100%; min-height:72px; margin:8px 0; }
    .cc-ad { display:grid; place-items:center; min-height:72px; overflow:hidden; border:1px dashed #94a3b8; border-radius:12px; background:#f8fafc; color:#334155; text-align:center; text-decoration:none; }
    .cc-ad-placeholder { gap:2px; padding:8px 12px; }
    .cc-ad-placeholder small { color:#64748b; font-size:.68rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
    .cc-ad-placeholder strong { color:#475569; font-size:.88rem; }
    .cc-ad-active { border-style:solid; border-color:#cbd5e1; background:#fff; }
    .cc-ad-active img { display:block; width:100%; max-height:180px; object-fit:contain; background:#fff; }
    .cc-ad-active article { display:grid; gap:4px; place-items:center; min-height:72px; padding:10px 16px; }
    .cc-ad-active article small { color:#64748b; font-size:.68rem; text-transform:uppercase; }
  `;
  document.head.appendChild(style);

  function esc(value) {
    return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  }

  function currentLocation() {
    const context = document.documentElement;
    const body = document.body;
    return {
      city: context.dataset.adCity || body.dataset.adCity || "",
      region: context.dataset.adRegion || body.dataset.adRegion || "",
      country: context.dataset.adCountry || body.dataset.adCountry || "",
    };
  }

  function placeholder(container) {
    container.innerHTML = `
      <article class="cc-ad cc-ad-placeholder" aria-label="Advertisement placeholder">
        <small>Advertisement</small>
        <strong>Available advertising space</strong>
      </article>`;
  }

  async function loadContainer(container) {
    const placement = container.dataset.adPlacement || "live";
    const location = currentLocation();
    const params = new URLSearchParams({ placement, city: location.city, region: location.region, country: location.country });
    try {
      const response = await fetch(`/api/public/advertisements?${params}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Ad service unavailable");
      const data = await response.json();
      const ads = Array.isArray(data.advertisements) ? data.advertisements : [];
      if (!ads.length) {
        placeholder(container);
        return;
      }
      let index = 0;
      const render = () => {
        const ad = ads[index % ads.length];
        const content = ad.image_url
          ? `<img src="${esc(ad.image_url)}" alt="${esc(ad.title)}" />`
          : `<article><small>Advertisement</small><strong>${esc(ad.title)}</strong></article>`;
        container.innerHTML = ad.click_url
          ? `<a class="cc-ad cc-ad-active" href="${esc(ad.click_url)}" target="_blank" rel="sponsored noopener">${content}</a>`
          : `<div class="cc-ad cc-ad-active">${content}</div>`;
        index += 1;
      };
      render();
      if (ads.length > 1) window.setInterval(render, ROTATE_MS);
    } catch (error) {
      placeholder(container);
    }
  }

  async function discoverSignedInLocation() {
    try {
      const token = (() => {
        try { return localStorage.getItem("cricketClubAppAuthToken") || ""; } catch (error) { return ""; }
      })();
      if (!token) return;
      const response = await fetch("/api/player/summary", { headers: { "X-Auth-Token": token, Accept: "application/json" } });
      if (!response.ok) return;
      const data = await response.json();
      const member = data.member || {};
      const club = data.club || {};
      document.body.dataset.adCity = member.city || club.city || "";
      document.body.dataset.adCountry = member.country || club.country || "Canada";
    } catch (error) {
      // Public and signed-out pages use Canada-wide targeting only.
    }
  }

  document.addEventListener("DOMContentLoaded", async () => {
    await discoverSignedInLocation();
    document.querySelectorAll("[data-ad-placement]").forEach(loadContainer);
  });

  window.CricketClubAppAds = {
    setLocation(city = "", region = "", country = "") {
      document.body.dataset.adCity = city;
      document.body.dataset.adRegion = region;
      document.body.dataset.adCountry = country;
      document.querySelectorAll("[data-ad-placement]").forEach(loadContainer);
    },
  };
})();
