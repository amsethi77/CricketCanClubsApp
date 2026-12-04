(() => {
  const ROTATE_MS = 30000;

  const style = document.createElement("style");
  style.textContent = `
    .page-shell, .live-shell { padding-top:8px !important; }
    .page-shell > [data-public-header], .live-shell > [data-public-header] { margin-bottom:0; }
    .cc-ad-slot { width:100%; max-width:1380px; min-height:0; margin:4px auto 8px; }
    .cc-ad { display:grid; place-items:center; min-height:72px; overflow:hidden; border:1px dashed #94a3b8; border-radius:12px; background:#f8fafc; color:#334155; text-align:center; text-decoration:none; }
    .cc-ad-placeholder { gap:2px; padding:8px 12px; }
    .cc-ad-placeholder small { color:#64748b; font-size:.68rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
    .cc-ad-placeholder strong { color:#475569; font-size:.88rem; }
    .cc-ad-active { border-style:solid; border-color:#cbd5e1; background:#fff; }
    .cc-ad-active img { display:block; width:100%; max-height:180px; object-fit:contain; background:#fff; }
    .cc-ad-active article { display:grid; gap:4px; place-items:center; min-height:72px; padding:10px 16px; }
    .cc-ad-active article small { color:#64748b; font-size:.68rem; text-transform:uppercase; }
    .cc-ad-dashboard-card { display:grid; grid-template-columns:minmax(220px,38%) minmax(0,1fr) auto; align-items:center; gap:16px; width:100%; min-height:176px; padding:8px 12px 8px 8px; border:1px solid #e2e8f0; border-radius:14px; background:#fff; box-shadow:0 6px 18px rgba(15,23,42,.08); color:#0f172a; text-decoration:none; }
    .cc-ad-dashboard-image { width:100%; height:160px; overflow:hidden; border-radius:12px; background:#fff; }
    .cc-ad-dashboard-image img { width:100%; height:100%; display:block; object-fit:contain; object-position:center; background:#fff; }
    .cc-ad-dashboard-image a { display:block; width:100%; height:100%; }
    .cc-ad-dashboard-copy { min-width:0; display:grid; gap:4px; }
    .cc-ad-dashboard-copy small { color:#b45309; font-size:.68rem; font-weight:900; letter-spacing:.12em; text-transform:uppercase; }
    .cc-ad-dashboard-copy h2 { margin:0; color:#0f172a; font-size:1.18rem; line-height:1.2; }
    .cc-ad-dashboard-copy p { margin:0; color:#475569; font-size:.84rem; line-height:1.35; }
    .cc-ad-dashboard-details { display:flex; flex-wrap:wrap; gap:8px 14px; color:#64748b; font-size:.78rem; }
    .cc-ad-dashboard-details span { display:inline-flex; align-items:center; gap:5px; }
    .cc-ad-dashboard-cta { display:inline-flex; min-width:150px; min-height:48px; align-items:center; justify-content:center; border-radius:12px; background:#d62839; color:#fff; font-weight:800; text-decoration:none; box-shadow:0 8px 18px rgba(214,40,57,.22); }
    .cc-ad-dashboard-cta:hover { background:#be123c; color:#fff; }
    @media (max-width:900px) { .cc-ad-dashboard-card { grid-template-columns:minmax(180px,36%) minmax(0,1fr) minmax(130px,auto); gap:12px; } .cc-ad-dashboard-cta { min-width:130px; } }
    @media (max-width:640px) { .page-shell, .live-shell { padding-top:4px !important; } .cc-ad-slot { min-height:0; margin:4px auto 6px; } .cc-ad-dashboard-card { grid-template-columns:minmax(0,1fr); gap:0; min-height:0; padding:0; border:0; border-radius:12px; background:transparent; box-shadow:none; } .cc-ad-dashboard-image { height:150px; max-height:150px; border-radius:12px; } .cc-ad-dashboard-copy { display:none !important; } .cc-ad-dashboard-details { display:none !important; } .cc-ad-dashboard-cta { display:none !important; } }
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

  function safeHttpUrl(value) {
    const raw = String(value || "").trim();
    try {
      const url = new URL(raw, window.location.origin);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch (error) {
      return "";
    }
  }

  function phoneLink(value) {
    const digits = String(value || "").replace(/[^\d+]/g, "");
    return digits ? `tel:${digits}` : "";
  }

  function dashboardCard(ad) {
    const image = safeHttpUrl(ad.image_url);
    const clickUrl = safeHttpUrl(ad.click_url);
    const phoneUrl = phoneLink(ad.phone);
    const imageDestination = clickUrl || phoneUrl;
    const ctaTextRaw = String(ad.cta_text || "").trim();
    const prefersPhone = /\b(call|phone|order)\b/i.test(ctaTextRaw);
    const destination = prefersPhone && phoneUrl ? phoneUrl : (phoneUrl ? phoneUrl : clickUrl);
    const ctaText = esc(phoneUrl ? "Call to order" : (ad.cta_text || "Visit Website"));
    const description = esc(ad.description || "");
    const address = esc(ad.address || "");
    const phone = esc(ad.phone || "");
    const title = esc(ad.title || "");
    const details = [
      address ? `<span><b aria-hidden="true">📍</b>${address}</span>` : "",
      phone ? `<span><b aria-hidden="true">☎</b>${phone}</span>` : "",
    ].filter(Boolean).join("");
    const card = `
      <article class="cc-ad-dashboard-card">
        <div class="cc-ad-dashboard-image">${imageDestination ? `<a href="${esc(imageDestination)}" ${phoneUrl && !clickUrl ? `aria-label="Call ${title || "advertiser"}"` : `target="_blank" rel="sponsored noopener" aria-label="${title || "Advertisement"} website"`}>${image ? `<img src="${esc(image)}" alt="${title || "Advertisement"}" />` : `<div class="cc-ad-placeholder"><small>Advertisement</small>${title ? `<strong>${title}</strong>` : ""}</div>`}</a>` : `<div>${image ? `<img src="${esc(image)}" alt="${title || "Advertisement"}" />` : `<div class="cc-ad-placeholder"><small>Advertisement</small>${title ? `<strong>${title}</strong>` : ""}</div>`}</div>`}</div>
        <div class="cc-ad-dashboard-copy">
          <small>Sponsored</small>
          ${title ? `<h2>${title}</h2>` : ""}
          ${description ? `<p>${description}</p>` : ""}
          ${details ? `<div class="cc-ad-dashboard-details">${details}</div>` : ""}
        </div>
        ${destination ? `<a class="cc-ad-dashboard-cta" href="${esc(destination)}" ${phoneUrl ? 'aria-label="Call advertiser"' : 'target="_blank" rel="sponsored noopener"'}>${ctaText}</a>` : `<span class="cc-ad-dashboard-cta">${ctaText}</span>`}
      </article>`;
    return card;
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
        if (placement === "dashboard" || placement === "live" || placement === "player_profile" || placement === "all") {
          container.innerHTML = dashboardCard(ad);
          index += 1;
          return;
        }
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
