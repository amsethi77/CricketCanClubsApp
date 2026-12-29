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
    /* Dec 21 2026 (Amit: "We have to improve the Ad's look and feel on dashboard, live score and player profile pages";
       then "improve it more"): the ad card in the app's look - the picture whole on a soft blurred copy of itself (no
       white bars, never covered by text), a "Sponsored" tag, the name, offer and Call / website buttons under it (on a
       phone the picture itself opens the website - no website button, Dec 28 2026); several ads fade from one to the next with dots, a thin timer line and a swipe. README "Ads look". */
    .cc-adx { position:relative; display:grid; grid-template-columns:minmax(0,1fr); overflow:hidden; border-radius:22px; background:#fff; border:1px solid #e8edf5; box-shadow:0 10px 28px rgba(15,23,42,.10); color:#0f172a; animation:ccAdIn .5s ease; transition:transform .2s ease, box-shadow .2s ease; touch-action:pan-y; }
    @keyframes ccAdIn { from { opacity:0; transform:translateY(6px) scale(.99); } to { opacity:1; transform:none; } }
    .cc-adx-media { position:relative; display:block; height:180px; overflow:hidden; background:#0f172a; text-decoration:none; color:#fff; }
    .cc-adx-bg { position:absolute; inset:-30px; background-size:cover; background-position:center; filter:blur(26px) saturate(1.35) brightness(.8); transform:scale(1.12); }
    .cc-adx-media img { position:relative; display:block; width:100%; height:100%; object-fit:contain; transition:transform .6s ease; }
    .cc-adx:hover .cc-adx-media img { transform:scale(1.03); }
    .cc-adx-shade { position:absolute; left:0; right:0; bottom:0; height:62%; background:linear-gradient(180deg,rgba(15,23,42,0) 0%,rgba(15,23,42,.55) 45%,rgba(15,23,42,.88) 100%); pointer-events:none; }
    .cc-adx-over { position:absolute; left:14px; right:14px; bottom:12px; display:grid; gap:5px; pointer-events:none; }
    .cc-adx-over b { font-size:1.18rem; font-weight:900; line-height:1.15; letter-spacing:-.01em; color:#fff; text-shadow:0 2px 10px rgba(0,0,0,.45); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
    .cc-adx-place { justify-self:start; display:inline-flex; align-items:center; gap:4px; max-width:100%; padding:3px 10px; border-radius:999px; background:rgba(255,255,255,.18); border:1px solid rgba(255,255,255,.28); color:#fff; font-size:.72rem; font-weight:700; backdrop-filter:blur(6px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .cc-adx-noimg { position:absolute; inset:0; background:radial-gradient(120% 120% at 100% 0%,#e11d48 0%,transparent 55%),linear-gradient(135deg,#132552,#0c1a3b); }
    .cc-adx-noimg::after { content:"📣"; position:absolute; right:16px; top:38px; font-size:2.4rem; opacity:.9; }
    .cc-adx-media.is-text { height:128px; }
    .cc-adx-tag { position:absolute; left:12px; top:12px; display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:999px; background:rgba(255,255,255,.92); color:#0f172a; font-size:.62rem; font-weight:900; letter-spacing:.1em; text-transform:uppercase; box-shadow:0 4px 12px rgba(0,0,0,.18); }
    .cc-adx-tag::before { content:""; width:6px; height:6px; border-radius:50%; background:#e11d48; }
    .cc-adx-body { display:flex; flex-direction:column; align-items:stretch; gap:12px; padding:12px 14px 16px; min-width:0; }
    .cc-adx-text { min-width:0; flex:1 1 auto; }
    .cc-adx-text b { display:block; margin-bottom:3px; font-size:1.12rem; font-weight:900; line-height:1.2; color:#0f172a; }
    .cc-adx-text b.is-dup { display:none; }
    .cc-adx-text p { margin:0; color:#334155; font-size:.9rem; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
    .cc-adx-text small { display:block; margin-top:4px; color:#64748b; font-size:.76rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .cc-adx-actions { display:flex; gap:8px; }
    .cc-adx-actions .cc-adx-btn { flex:1 1 0; }
    .cc-adx-btn { display:inline-flex; align-items:center; justify-content:center; gap:7px; min-height:44px; padding:8px 16px; border-radius:999px; font-weight:800; font-size:.88rem; text-decoration:none; white-space:nowrap; transition:transform .15s ease, box-shadow .15s ease; }
    .cc-adx-btn svg { width:17px; height:17px; flex:0 0 auto; fill:none; stroke:currentColor; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; }
    .cc-adx-btn.is-web { background:linear-gradient(135deg,#f43f5e,#be123c); color:#fff; box-shadow:0 8px 18px rgba(225,29,72,.28); }
    .cc-adx-btn.is-phone { background:#ecfdf5; color:#047857; box-shadow:inset 0 0 0 1.5px #a7f3d0; }
    .cc-adx-btn:hover { transform:translateY(-1px); }
    .cc-adx-btn:focus-visible, .cc-adx-media:focus-visible { outline:3px solid #1d4ed8; outline-offset:2px; }
    .cc-adx-dots { position:absolute; right:12px; top:14px; display:flex; gap:5px; z-index:2; }
    .cc-adx-dots button { width:8px; height:8px; min-height:0; padding:0; border:0; border-radius:50%; background:rgba(255,255,255,.55); box-shadow:0 1px 4px rgba(0,0,0,.3); cursor:pointer; transition:width .25s ease; }
    .cc-adx-dots button.is-on { width:20px; border-radius:6px; background:#fff; }
    .cc-adx-timer { position:absolute; left:0; bottom:0; height:3px; width:100%; transform-origin:left; background:linear-gradient(90deg,#f43f5e,#fb7185); animation:ccAdTimer var(--cc-ad-ms,15000ms) linear forwards; }
    .cc-adx:hover .cc-adx-timer, .cc-adx:focus-within .cc-adx-timer { animation-play-state:paused; }
    @keyframes ccAdTimer { from { transform:scaleX(0); } to { transform:scaleX(1); } }
    .cc-adx-empty { display:flex; align-items:center; gap:14px; padding:14px 16px; border-radius:20px; border:1.5px dashed #cbd5e1; background:linear-gradient(135deg,#f8fafc,#fff); color:#475569; }
    .cc-adx-empty span:first-child { display:grid; place-items:center; width:42px; height:42px; border-radius:14px; background:#fff1f2; font-size:1.3rem; }
    .cc-adx-empty small { display:block; color:#94a3b8; font-size:.64rem; font-weight:800; letter-spacing:.1em; text-transform:uppercase; }
    .cc-adx-empty strong { display:block; color:#334155; font-size:.92rem; }
    @media (min-width:720px) {
      .cc-adx { grid-template-columns:minmax(240px,40%) minmax(0,1fr); }
      .cc-adx:hover { transform:translateY(-2px); box-shadow:0 16px 36px rgba(15,23,42,.14); }
      .cc-adx-media, .cc-adx-media.is-text { height:190px; }
      .cc-adx-shade, .cc-adx-over { display:none; }
      .cc-adx-body { flex-direction:row; align-items:center; padding:18px 22px; gap:18px; }
      .cc-adx-text b, .cc-adx-text b.is-dup { display:block; font-size:1.25rem; }
      .cc-adx-text p { margin-top:4px; font-size:.95rem; }
      .cc-adx-actions { flex:0 0 auto; flex-direction:column; }
      .cc-adx-actions .cc-adx-btn { flex:0 0 auto; min-width:150px; }
      .cc-adx-dots { right:auto; left:calc(40% - 70px); top:auto; bottom:14px; }
      .cc-adx-noimg::after { top:auto; bottom:18px; right:20px; font-size:3rem; }
    }
    html[data-theme="dark"] .cc-adx { background:#172033; border-color:#334155; color:#e5edf7; }
    html[data-theme="dark"] .cc-adx-text b { color:#f8fafc; }
    html[data-theme="dark"] .cc-adx-text p, html[data-theme="dark"] .cc-adx-text small { color:#cbd5e1; }
    html[data-theme="dark"] .cc-adx-btn.is-phone { background:#064e3b; color:#d1fae5; box-shadow:none; }
    html[data-theme="dark"] .cc-adx-empty { background:#172033; border-color:#334155; }
    @media (max-width:719px) { .cc-adx-btn.is-web { display:none !important; } .cc-adx-body-webonly { display:none !important; } }
    @media (prefers-reduced-motion:reduce) { .cc-adx, .cc-adx-media img, .cc-adx-btn { animation:none; transition:none; } .cc-adx-timer { display:none; } }
    @media (max-width:600px) { html,body { overflow-x:clip; } .page-shell, .live-shell { padding-top:4px !important; } .cc-ad-slot { min-height:0; margin:4px auto 6px; overflow:visible; } .cc-ad-dashboard-card { display:block; height:auto; min-height:0; width:100%; padding:0; box-sizing:border-box; border:0; border-radius:10px; background:transparent; box-shadow:none; overflow:hidden; } .cc-ad-dashboard-image { width:100%; height:auto; max-height:180px; padding:0; border-radius:10px; } .cc-ad-dashboard-image a { height:auto; } .cc-ad-dashboard-image img { width:100%; height:auto; max-height:180px; } .cc-ad-mobile-phone { display:none !important; } .cc-ad-mobile-web { display:none !important; } .cc-ad-dashboard-copy { display:none !important; } .cc-ad-dashboard-details { display:none !important; } .cc-ad-dashboard-cta { display:none !important; } }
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
    // Dec 21 2026: same words, in the app's card look
    container.innerHTML = `
      <article class="cc-adx-empty" aria-label="Advertisement placeholder">
        <span aria-hidden="true">📣</span>
        <span><small>Advertisement</small><strong>Available advertising space</strong></span>
      </article>`;
  }

  function safeHttpUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return ""; // Dec 21 2026: an empty image / website was read as this site's own address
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
        <div class="cc-ad-dashboard-image">${imageDestination ? `<a href="${esc(imageDestination)}" ${phoneUrl && !clickUrl ? `aria-label="Call ${title || "advertiser"}"` : `target="_blank" rel="sponsored noopener" aria-label="${title || "Advertisement"} website"`}>${image ? `<img src="${esc(image)}" alt="${title || "Advertisement"}" />` : `<div class="cc-ad-placeholder"><small>Advertisement</small>${title ? `<strong>${title}</strong>` : ""}</div>`}</a>` : `<div>${image ? `<img src="${esc(image)}" alt="${title || "Advertisement"}" />` : `<div class="cc-ad-placeholder"><small>Advertisement</small>${title ? `<strong>${title}</strong>` : ""}</div>`}</div>`}</div>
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

  // Dec 21 2026 (Amit): the new ad card - same ad fields and links as dashboardCard above (picture -> website or
  // phone, Call / website buttons, name, offer, address), laid out like the rest of the app. README "Ads look".
  function adCard(ad, index, total) {
    const image = safeHttpUrl(ad.image_url);
    const clickUrl = safeHttpUrl(ad.click_url);
    const phoneUrl = phoneLink(ad.phone);
    const imageDestination = clickUrl || phoneUrl;
    const title = esc(ad.title || "");
    const description = esc(ad.description || "");
    const address = esc(ad.address || "");
    const place = esc(String(ad.address || "").split(",").map((part) => part.trim()).filter(Boolean).slice(-1)[0] || "");
    const ctaText = esc(String(ad.cta_text || "").trim() || "Visit website");
    const linkAttrs = (url) => (url.startsWith("tel:") ? "" : ' target="_blank" rel="sponsored noopener"');
    const picture = image
      ? `<span class="cc-adx-bg" style="background-image:url('${esc(image).replace(/'/g, "%27")}')" aria-hidden="true"></span><img src="${esc(image)}" alt="${title || "Advertisement"}" loading="lazy" />`
      : `<span class="cc-adx-noimg" aria-hidden="true"></span>`;
    // an ad without a picture: its name (and town) on the coloured block. A picture is never covered - the
    // advertiser's own artwork shows whole, and the name goes under it.
    const over = !image && (title || place)
      ? `<span class="cc-adx-shade" aria-hidden="true"></span><span class="cc-adx-over">${title ? `<b>${title}</b>` : ""}${place ? `<span class="cc-adx-place">📍 ${place}</span>` : ""}</span>`
      : "";
    const inside = `${picture}${over}<span class="cc-adx-tag">Sponsored</span>`;
    const media = imageDestination
      ? `<a class="cc-adx-media${image ? "" : " is-text"}" href="${esc(imageDestination)}"${linkAttrs(imageDestination)} aria-label="${title || "Advertisement"}">${inside}</a>`
      : `<div class="cc-adx-media${image ? "" : " is-text"}">${inside}</div>`;
    const globe = globeIcon();
    const buttons = [
      phoneUrl ? `<a class="cc-adx-btn is-phone" href="${esc(phoneUrl)}" aria-label="Call ${title || "advertiser"}">${phoneIcon()}<span>Call</span></a>` : "",
      clickUrl ? `<a class="cc-adx-btn is-web" href="${esc(clickUrl)}" target="_blank" rel="sponsored noopener">${globe}<span>${ctaText}</span></a>` : "",
    ].join("");
    const text = title || description || address
      ? `<div class="cc-adx-text">${title ? `<b class="${image ? "" : "is-dup"}">${title}</b>` : ""}${description ? `<p>${description}</p>` : ""}${address ? `<small>📍 ${address}</small>` : ""}</div>`
      : "";
    const dots = total > 1
      ? `<div class="cc-adx-dots" role="group" aria-label="More ads">${Array.from({ length: total }, (_, at) => `<button type="button" class="${at === index ? "is-on" : ""}" data-ad-dot="${at}" aria-label="Ad ${at + 1} of ${total}"${at === index ? ' aria-current="true"' : ""}></button>`).join("")}</div>`
      : "";
    const timer = total > 1 ? `<span class="cc-adx-timer" style="--cc-ad-ms:${ROTATE_MS}ms" aria-hidden="true"></span>` : "";
    // Dec 28 2026 (Amit): on a phone the big "Visit website" button took over the screen - the picture already opens
    // the website, so phones don't show that button. If nothing else is left under the picture (no name, offer,
    // address or Call), that strip is hidden on a phone too.
    // (an ad without a picture already shows its name on the coloured block, so its name alone doesn't count)
    const textUnderPicture = Boolean(description || address || (title && image));
    const webOnly = !textUnderPicture && !phoneUrl && clickUrl && imageDestination === clickUrl ? " cc-adx-body-webonly" : "";
    return `<article class="cc-adx dashboard-ad-banner${webOnly ? " cc-adx-is-webonly" : ""}" aria-label="Sponsored: ${title || "advertisement"}">${media}${text || buttons ? `<div class="cc-adx-body${webOnly}">${text}${buttons ? `<div class="cc-adx-actions">${buttons}</div>` : ""}</div>` : ""}${dots}${timer}</article>`;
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
          container.innerHTML = adCard(ad, index % ads.length, ads.length);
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
      if (container._ccAdTimer) window.clearInterval(container._ccAdTimer);
      if (ads.length > 1) {
        // a dot (or a swipe) shows that ad now and restarts the 15 s timer
        const restart = () => {
          window.clearInterval(container._ccAdTimer);
          container._ccAdTimer = window.setInterval(() => { if (!container._ccAdPaused) render(); }, ROTATE_MS);
        };
        const show = (at) => {
          index = ((at % ads.length) + ads.length) % ads.length;
          render();
          restart();
        };
        container.onclick = (event) => {
          const dot = event.target.closest("[data-ad-dot]");
          if (dot) show(Number(dot.dataset.adDot) || 0);
        };
        // swipe left / right on a phone; the ad waits while a finger or the mouse is on it
        let startX = null;
        container.ontouchstart = (event) => { startX = event.touches[0].clientX; container._ccAdPaused = true; };
        container.ontouchend = (event) => {
          container._ccAdPaused = false;
          if (startX === null) return;
          const moved = event.changedTouches[0].clientX - startX;
          startX = null;
          if (Math.abs(moved) > 40) show((index - 1) + (moved < 0 ? 1 : -1));
        };
        container.onmouseenter = () => { container._ccAdPaused = true; };
        container.onmouseleave = () => { container._ccAdPaused = false; };
        restart();
      }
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
