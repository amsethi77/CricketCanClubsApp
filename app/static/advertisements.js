(() => {
  const ROTATE_MS = 15000;

  const style = document.createElement("style");
  style.textContent = `
    .page-shell, .live-shell { padding-top:8px !important; }
    .page-shell > [data-public-header], .live-shell > [data-public-header] { margin-bottom:0; }
    .cc-ad-slot { width:100%; max-width:none; min-height:0; margin:4px 0 8px; overflow:visible; }
    .cc-ad-slot[data-ad-placement="player_profile"] { max-width:1040px; }
    .cc-ad { display:grid; place-items:center; min-height:72px; overflow:hidden; border:1px dashed #94a3b8; border-radius:12px; background:#f8fafc; color:#334155; text-align:center; text-decoration:none; }
    .cc-ad-placeholder { gap:2px; padding:8px 12px; }
    .cc-ad-placeholder small { color:#64748b; font-size:.68rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase; }
    .cc-ad-placeholder strong { color:#475569; font-size:.88rem; }
    .cc-ad-active { border-style:solid; border-color:#cbd5e1; background:#fff; }
    .cc-ad-active img { display:block; width:100%; max-height:180px; object-fit:contain; background:#fff; }
    .cc-ad-active article { display:grid; gap:4px; place-items:center; min-height:72px; padding:10px 16px; }
    .cc-ad-active article small { color:#64748b; font-size:.68rem; text-transform:uppercase; }
    .cc-ad-dashboard-card { width:100%; max-width:none; height:158px; display:grid; grid-template-columns:30% 50% 20%; align-items:center; overflow:hidden; box-sizing:border-box; gap:0; padding:0; border:1px solid #e2e8f0; border-radius:14px; background:var(--panel-bg,#fff); box-shadow:0 4px 14px rgba(15,23,42,.07); color:var(--text-primary,#0f172a); text-decoration:none; }
    .cc-ad-dashboard-image { position:relative; width:100%; height:158px; overflow:hidden; border-radius:14px 0 0 14px; background:var(--panel-bg,#fff); padding:8px; box-sizing:border-box; }
    .cc-ad-dashboard-image img { width:100%; height:100%; display:block; object-fit:contain; object-position:center; background:#fff; }
    .cc-ad-dashboard-image a { display:block; width:100%; height:100%; }
    .cc-ad-dashboard-copy { min-width:0; display:grid; gap:3px; align-content:center; padding:12px 18px; }
    .cc-ad-dashboard-copy small { color:#b45309; font-size:.68rem; font-weight:900; letter-spacing:.12em; text-transform:uppercase; }
    .cc-ad-dashboard-copy h2 { margin:0; color:#0f172a; font-size:1.18rem; line-height:1.2; }
    .cc-ad-dashboard-copy p { margin:0; color:#475569; font-size:.84rem; line-height:1.35; }
    .cc-ad-dashboard-details { display:flex; flex-wrap:wrap; gap:8px 14px; color:#64748b; font-size:.78rem; }
    .cc-ad-dashboard-details span { display:inline-flex; align-items:center; gap:5px; }
    .cc-ad-dashboard-cta { display:inline-flex; justify-self:center; width:56px; height:56px; min-height:56px; align-items:center; justify-content:center; border-radius:50%; background:#d62839; color:#fff; font-weight:800; text-decoration:none; box-shadow:0 6px 14px rgba(214,40,57,.18); }
    .cc-ad-dashboard-cta.is-phone { background:#16803a; box-shadow:0 6px 14px rgba(22,128,58,.20); }
    .cc-ad-dashboard-cta svg { width:26px; height:26px; display:block; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
    .cc-ad-mobile-phone { display:none; }
    .cc-ad-mobile-web { display:none; }
    .cc-ad-dashboard-cta:hover { background:#be123c; color:#fff; }
    html[data-theme="dark"] .cc-ad-dashboard-card { border-color:#334155; background:#172033; color:#e5edf7; box-shadow:0 8px 22px rgba(0,0,0,.24); }
    html[data-theme="dark"] .cc-ad-dashboard-copy h2 { color:#f8fafc; }
    html[data-theme="dark"] .cc-ad-dashboard-copy p,
    html[data-theme="dark"] .cc-ad-dashboard-details { color:#cbd5e1; }
    @media (max-width:900px) { .cc-ad-dashboard-card { grid-template-columns:34% 46% 20%; } .cc-ad-dashboard-copy { padding:10px 14px; } .cc-ad-dashboard-cta { max-width:150px; } }
    @media (max-width:600px) { html,body { overflow-x:clip; } .page-shell, .live-shell { padding-top:4px !important; } .cc-ad-slot { min-height:0; margin:4px auto 6px; overflow:visible; } .cc-ad-dashboard-card { display:block; height:auto; min-height:0; width:100%; padding:0; box-sizing:border-box; border:0; border-radius:10px; background:transparent; box-shadow:none; overflow:hidden; } .cc-ad-dashboard-image { width:100%; height:auto; max-height:180px; padding:0; border-radius:10px; } .cc-ad-dashboard-image a { height:auto; } .cc-ad-dashboard-image img { width:100%; height:auto; max-height:180px; } .cc-ad-mobile-phone { position:absolute; right:10px; bottom:10px; display:grid; width:44px; height:44px; place-items:center; border-radius:50%; background:#16803a; color:#fff; box-shadow:0 5px 14px rgba(22,128,58,.28); z-index:3; text-decoration:none; } .cc-ad-mobile-phone svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; } .cc-ad-mobile-web { position:absolute; right:10px; bottom:10px; display:grid; width:44px; height:44px; place-items:center; border-radius:50%; background:#d62839; color:#fff; box-shadow:0 5px 14px rgba(214,40,57,.24); z-index:3; text-decoration:none; } .cc-ad-mobile-web svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; } .cc-ad-dashboard-copy { display:none !important; } .cc-ad-dashboard-details { display:none !important; } .cc-ad-dashboard-cta { display:none !important; } }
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

  function globeIcon() {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"></path></svg>`;
  }

  function phoneIcon() {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.1 3.5 10 8.2 7.8 10c1.2 2.5 3.1 4.4 5.6 5.6l1.8-2.2 4.7 2.9-.7 3.2c-.2.9-1 1.5-1.9 1.5C10 20.7 3.3 14 3 6.2c0-.9.6-1.7 1.5-1.9l2.6-.8z"></path></svg>`;
  }

  function dashboardCard(ad) {
    const image = safeHttpUrl(ad.image_url);
    const clickUrl = safeHttpUrl(ad.click_url);
    const phoneUrl = phoneLink(ad.phone);
    const imageDestination = clickUrl || phoneUrl;
    const destination = phoneUrl || clickUrl;
    const ctaKind = phoneUrl ? "phone" : "web";
    const ctaIcon = phoneUrl ? phoneIcon() : globeIcon();
    const description = esc(ad.description || "");
    const address = esc(ad.address || "");
    const phone = esc(ad.phone || "");
    const title = esc(ad.title || "");
    const details = [
      address ? `<span><b aria-hidden="true">📍</b>${address}</span>` : "",
      phone ? `<span><b aria-hidden="true">☎</b>${phone}</span>` : "",
    ].filter(Boolean).join("");
    const card = `
      <article class="cc-ad-dashboard-card dashboard-ad-banner">
        <div class="cc-ad-dashboard-image">${imageDestination ? `<a href="${esc(imageDestination)}" ${phoneUrl && !clickUrl ? `aria-label="Call ${title || "advertiser"}"` : `target="_blank" rel="sponsored noopener" aria-label="${title || "Advertisement"} website"`}>${image ? `<img src="${esc(image)}" alt="${title || "Advertisement"}" />` : `<div class="cc-ad-placeholder"><small>Advertisement</small>${title ? `<strong>${title}</strong>` : ""}</div>`}</a>` : `<div>${image ? `<img src="${esc(image)}" alt="${title || "Advertisement"}" />` : `<div class="cc-ad-placeholder"><small>Advertisement</small>${title ? `<strong>${title}</strong>` : ""}</div>`}</div>`}${phoneUrl ? `<a class="cc-ad-mobile-phone" href="${esc(phoneUrl)}" aria-label="Call advertiser">${phoneIcon()}</a>` : (clickUrl ? `<a class="cc-ad-mobile-web" href="${esc(clickUrl)}" target="_blank" rel="sponsored noopener" aria-label="Visit advertiser website">${globeIcon()}</a>` : "")}</div>
        <div class="cc-ad-dashboard-copy">
          <small>Sponsored</small>
          ${title ? `<h2>${title}</h2>` : ""}
          ${description ? `<p>${description}</p>` : ""}
          ${details ? `<div class="cc-ad-dashboard-details">${details}</div>` : ""}
        </div>
        ${destination ? `<a class="cc-ad-dashboard-cta ad-cta ${ctaKind === "phone" ? "is-phone" : "is-web"}" href="${esc(destination)}" ${phoneUrl ? 'aria-label="Call advertiser"' : 'target="_blank" rel="sponsored noopener" aria-label="Visit advertiser website"'}>${ctaIcon}</a>` : `<span class="cc-ad-dashboard-cta ad-cta ${ctaKind === "phone" ? "is-phone" : "is-web"}" aria-hidden="true">${ctaIcon}</span>`}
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
