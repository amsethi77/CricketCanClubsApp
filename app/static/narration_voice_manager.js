(() => {
  "use strict";

  const STORAGE_KEY = "ccNarrationSettings";
  const ACCENTS = ["en-CA", "en-US", "en-GB"];
  const DEFAULTS = {
    mainAccent: "en-CA",
    analystAccent: "en-CA",
    mainVoice: "",
    analystVoice: "",
    rate: 1,
    volume: 0.9,
    autoNarration: true,
  };
  const synth = window.speechSynthesis || null;
  let voices = [];
  let voiceSignature = "";
  let cloud = { available: false, reason: "Checking cloud narration configuration." };
  let fallbackReason = "";
  let selectionReasons = { main: "", analyst: "" };
  let lastSource = "Unavailable";
  let playbackId = 0;
  let activePlayback = null;

  function normalizeLanguage(value) {
    return String(value || "").trim().replace(/_/g, "-").toLowerCase();
  }

  function isEnglish(voice) {
    return normalizeLanguage(voice && voice.lang).split("-")[0] === "en";
  }

  function normalizedAccent(voice) {
    return normalizeLanguage(voice && voice.lang).split("-").slice(0, 2).join("-");
  }

  function voiceKey(voice) {
    return String(voice && voice.voiceURI || `${voice && voice.name || ""}|${normalizeLanguage(voice && voice.lang)}`);
  }

  function setSpeechActive(active) {
    window.ccNarrationSpeaking = Boolean(active);
  }

  function readSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      const stored = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
      return {
        ...DEFAULTS,
        ...stored,
        mainAccent: ACCENTS.includes(stored.mainAccent) ? stored.mainAccent : DEFAULTS.mainAccent,
        analystAccent: ACCENTS.includes(stored.analystAccent) ? stored.analystAccent : DEFAULTS.analystAccent,
        mainVoice: typeof stored.mainVoice === "string" ? stored.mainVoice : "",
        analystVoice: typeof stored.analystVoice === "string" ? stored.analystVoice : "",
        rate: Number.isFinite(Number(stored.rate)) ? Math.max(0.75, Math.min(1.25, Number(stored.rate))) : DEFAULTS.rate,
        volume: Number.isFinite(Number(stored.volume)) ? Math.max(0, Math.min(1, Number(stored.volume))) : DEFAULTS.volume,
        autoNarration: stored.autoNarration !== false,
      };
    } catch (error) {
      console.warn("[Narration] Could not read saved preferences.", error);
      return { ...DEFAULTS };
    }
  }

  let settings = readSettings();

  function persistSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch (error) {
      console.warn("[Narration] Could not save preferences.", error);
      fallbackReason = "Narration preferences could not be saved on this browser.";
    }
    window.dispatchEvent(new CustomEvent("ccnarrationsettingschange"));
  }

  function refreshVoices() {
    let refreshed = [];
    try {
      refreshed = synth ? synth.getVoices() : [];
    } catch (error) {
      refreshed = [];
      fallbackReason = "The browser could not read its speech voice list.";
      console.error("[Narration] Voice discovery failed.", error);
    }
    const signature = refreshed.map((voice) => `${voiceKey(voice)}|${voice.lang}|${Boolean(voice.default)}`).join("\n");
    const changed = signature !== voiceSignature;
    voices = refreshed;
    voiceSignature = signature;
    if (changed) window.dispatchEvent(new CustomEvent("ccnarrationvoiceschange"));
    return voices.slice();
  }

  function waitForVoices(timeoutMs = 3000) {
    const current = refreshVoices();
    if (!synth || current.some(isEnglish)) return Promise.resolve(current);

    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        clearInterval(poll);
        if (synth && typeof synth.removeEventListener === "function") {
          synth.removeEventListener("voiceschanged", onChanged);
        }
        resolve(refreshVoices());
      };
      const onChanged = () => {
        if (refreshVoices().some(isEnglish)) finish();
      };
      const timeout = setTimeout(finish, timeoutMs);
      const poll = setInterval(() => {
        if (refreshVoices().some(isEnglish)) finish();
      }, 150);
      if (typeof synth.addEventListener === "function") {
        synth.addEventListener("voiceschanged", onChanged);
      }
    });
  }

  function orderedVoices(accent) {
    const englishVoices = voices.filter(isEnglish);
    const preference = normalizeLanguage(accent);
    const exact = englishVoices.filter((voice) => normalizedAccent(voice) === preference);
    const priority = ACCENTS
      .map(normalizeLanguage)
      .filter((language) => language !== preference);
    const otherEnglish = englishVoices
      .filter((voice) => !ACCENTS.map(normalizeLanguage).includes(normalizedAccent(voice)))
      .sort((a, b) => normalizeLanguage(a.lang).localeCompare(normalizeLanguage(b.lang)) || a.name.localeCompare(b.name));
    return [
      ...exact,
      ...priority.flatMap((language) => englishVoices.filter((voice) => normalizedAccent(voice) === language)),
      ...otherEnglish,
    ];
  }

  function resolveVoices() {
    refreshVoices();
    const englishVoices = voices.filter(isEnglish);
    const selected = {};
    selectionReasons = { main: "", analyst: "" };
    const roles = ["main", "analyst"];
    roles.forEach((role) => {
      const savedKey = settings[`${role}Voice`];
      const accent = settings[`${role}Accent`];
      const requested = savedKey && englishVoices.find((voice) => voiceKey(voice) === savedKey);
      const usedKeys = new Set(Object.values(selected).filter(Boolean).map(voiceKey));
      if (requested && isEnglish(requested) && !usedKeys.has(voiceKey(requested))) {
        selected[role] = requested;
        selectionReasons[role] = "Saved user-selected English voice is available.";
        return;
      }
      if (savedKey) {
        fallbackReason = requested
          ? `The saved ${role} commentator voice duplicates the other commentator; using a different English voice.`
          : `The saved ${role} commentator voice is unavailable or not English; using the configured English fallback.`;
      }
      selected[role] = orderedVoices(accent).find((voice) => !usedKeys.has(voiceKey(voice))) || null;
      if (selected[role]) {
        const selectedAccent = normalizedAccent(selected[role]);
        selectionReasons[role] = selectedAccent === normalizeLanguage(accent)
          ? `Automatic selection: requested ${accent} voice is available.`
          : `Automatic selection: requested ${accent} voice unavailable; selected ${selected[role].lang} by English fallback priority.`;
      } else {
        selectionReasons[role] = "No suitable distinct local English voice is available.";
      }
    });
    if (selected.main && selected.analyst && voiceKey(selected.main) === voiceKey(selected.analyst)) {
      selected.analyst = orderedVoices(settings.analystAccent).find((voice) => voiceKey(voice) !== voiceKey(selected.main)) || null;
    }
    if (!selected.main || !selected.analyst) {
      fallbackReason = englishVoices.length
        ? "Two distinct local English voices are not available. Configure Azure Speech or add another English voice."
        : "No local English speech voice is available. Configure Azure Speech or enable an English voice on this device.";
    }
    return selected;
  }

  function updateSettings(patch) {
    if (patch.mainAccent !== undefined && ACCENTS.includes(patch.mainAccent)) settings.mainAccent = patch.mainAccent;
    if (patch.analystAccent !== undefined && ACCENTS.includes(patch.analystAccent)) settings.analystAccent = patch.analystAccent;
    if (patch.mainVoice !== undefined && typeof patch.mainVoice === "string") settings.mainVoice = patch.mainVoice;
    if (patch.analystVoice !== undefined && typeof patch.analystVoice === "string") settings.analystVoice = patch.analystVoice;
    if (patch.rate !== undefined && Number.isFinite(Number(patch.rate))) settings.rate = Math.max(0.75, Math.min(1.25, Number(patch.rate)));
    if (patch.volume !== undefined && Number.isFinite(Number(patch.volume))) settings.volume = Math.max(0, Math.min(1, Number(patch.volume)));
    if (patch.autoNarration !== undefined) settings.autoNarration = Boolean(patch.autoNarration);
    if (settings.mainVoice && settings.mainVoice === settings.analystVoice) {
      if (patch.mainVoice !== undefined) settings.analystVoice = "";
      else settings.mainVoice = "";
      fallbackReason = "The two commentators need different voices; the duplicate selection was cleared.";
    }
    persistSettings();
    return { ...settings };
  }

  function voiceLabel(voice) {
    return voice ? `${voice.name} (${voice.lang})` : "No suitable local English voice";
  }

  function browserDetails() {
    const ua = String(navigator.userAgent || "");
    const browserMatch = ua.match(/(CriOS|Chrome|FxiOS|Firefox|EdgiOS|Edg|Version|Safari)\/([\d.]+)/i);
    const browserNames = { crios: "Chrome on iOS", chrome: "Chrome", fxios: "Firefox on iOS", firefox: "Firefox", edgios: "Edge on iOS", edg: "Edge", version: "Safari", safari: "Safari" };
    let os = "Unknown";
    if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
    else if (/Android/i.test(ua)) os = "Android";
    else if (/Windows/i.test(ua)) os = "Windows";
    else if (/Macintosh|Mac OS X/i.test(ua)) os = "macOS";
    else if (/Linux/i.test(ua)) os = "Linux";
    const key = browserMatch ? browserMatch[1].toLowerCase() : "";
    const name = browserNames[key] || (browserMatch ? browserMatch[1] : "Unknown browser");
    return { browser: browserMatch ? `${name} ${browserMatch[2]}` : name, os };
  }

  function diagnostics() {
    const chosen = resolveVoices();
    const cloudVoice = (role) => {
      const accent = settings[`${role}Accent`];
      const gender = String(window.ccMatchReplayGender || "male").toLowerCase() === "female" ? "female" : "male";
      const cloudRole = cloud.voices && cloud.voices[accent] && cloud.voices[accent][gender];
      return cloudRole && cloudRole[role] ? cloudRole[role] : "";
    };
    const selectedCloudMain = cloudVoice("main");
    const selectedCloudAnalyst = cloudVoice("analyst");
    const useCloudVoice = cloud.available && (lastSource === "Unavailable" || lastSource.startsWith("Azure Speech"));
    return {
      ...browserDetails(),
      speechSynthesisAvailable: Boolean(synth && window.SpeechSynthesisUtterance),
      voiceCount: voices.length,
      voices: voices.map((voice) => ({ name: voice.name, lang: voice.lang, isDefault: Boolean(voice.default) })),
      mainVoice: useCloudVoice ? selectedCloudMain : voiceLabel(chosen.main),
      analystVoice: useCloudVoice ? selectedCloudAnalyst : voiceLabel(chosen.analyst),
      mainSelectionReason: useCloudVoice ? "Configured Azure Speech voice selected for this commentator accent and match voice category." : selectionReasons.main,
      analystSelectionReason: useCloudVoice ? "Configured Azure Speech voice selected for this commentator accent and match voice category." : selectionReasons.analyst,
      browserMainVoice: voiceLabel(chosen.main),
      browserAnalystVoice: voiceLabel(chosen.analyst),
      audioSource: lastSource !== "Unavailable"
        ? lastSource
        : cloud.available ? "Azure Speech cloud audio (preferred; not played yet)" : (synth ? "Browser speech synthesis" : "Unavailable"),
      cloudAvailable: cloud.available,
      fallbackReason: fallbackReason || (cloud.available ? "" : cloud.reason),
    };
  }

  async function refreshCloudStatus() {
    try {
      const response = await fetch("/api/public/narration/status", { headers: { Accept: "application/json" }, cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Cloud narration status could not be loaded.");
      cloud = {
        available: Boolean(result.available),
        reason: String(result.reason || ""),
        voices: result.voices || {},
      };
    } catch (error) {
      cloud = { available: false, reason: "Cloud narration status could not be reached; using local English voices when available." };
      console.error("[Narration] Could not load cloud status.", error);
    }
    window.dispatchEvent(new CustomEvent("ccnarrationvoiceschange"));
    return { ...cloud };
  }

  function finishPlayback(playback, error, result) {
    if (activePlayback !== playback) return;
    activePlayback = null;
    setSpeechActive(false);
    if (playback.audio) {
      playback.audio.onended = null;
      playback.audio.onerror = null;
      playback.audio.pause();
      if (playback.objectUrl) URL.revokeObjectURL(playback.objectUrl);
    }
    if (error) playback.reject(error);
    else playback.resolve(result || { cancelled: false });
  }

  function cancel() {
    playbackId += 1;
    const current = activePlayback;
    activePlayback = null;
    if (current) {
      if (current.controller) current.controller.abort();
      if (current.audio) {
        current.audio.pause();
        current.audio.onended = null;
        current.audio.onerror = null;
        if (current.audioDone) current.audioDone({ cancelled: true });
        if (current.objectUrl) URL.revokeObjectURL(current.objectUrl);
      }
      current.resolve({ cancelled: true });
    }
    setSpeechActive(false);
    if (synth) synth.cancel();
  }

  async function playCloud(text, role, playback) {
    const controller = new AbortController();
    playback.controller = controller;
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch("/api/public/narration/audio", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify({
          text,
          commentator: role,
          accent: settings[`${role}Accent`],
          gender: String(window.ccMatchReplayGender || "male").toLowerCase() === "female" ? "female" : "male",
          rate: settings.rate,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        let detail = "";
        try {
          const data = await response.json();
          detail = data.detail || "";
        } catch (error) {
          detail = "";
        }
        throw new Error(detail || `Azure Speech returned HTTP ${response.status}.`);
      }
      const blob = await response.blob();
      if (activePlayback !== playback) return;
      playback.objectUrl = URL.createObjectURL(blob);
      playback.audio = new Audio(playback.objectUrl);
      playback.audio.volume = settings.volume;
      lastSource = "Azure Speech cloud audio";
      setSpeechActive(true);
      await new Promise((resolve, reject) => {
        playback.audioDone = resolve;
        playback.audio.onended = () => {
          lastSource = "Azure Speech cloud audio";
          finishPlayback(playback, null);
          resolve("played");
        };
        playback.audio.onerror = () => reject(new Error("Cloud narration audio could not be played."));
        playback.audio.play().catch(reject);
      });
      lastSource = "Azure Speech cloud audio";
      fallbackReason = "";
      return "played";
    } finally {
      clearTimeout(timeout);
    }
  }

  function playBrowser(text, role, playback) {
    if (!synth || !window.SpeechSynthesisUtterance) {
      throw new Error("Browser speech is unavailable and cloud narration could not be used.");
    }
    const selected = resolveVoices()[role];
    if (!selected || !isEnglish(selected)) {
      throw new Error(fallbackReason || "A suitable local English voice is unavailable. Configure Azure Speech or enable an English voice.");
    }
    const current = refreshVoices().find((voice) => voiceKey(voice) === voiceKey(selected));
    if (!current || !isEnglish(current)) {
      throw new Error("The selected English voice became unavailable before playback.");
    }
    const utterance = new window.SpeechSynthesisUtterance(text);
    utterance.rate = settings.rate;
    utterance.volume = settings.volume;
    utterance.voice = current;
    utterance.lang = current.lang;
    utterance.onend = () => {
      lastSource = "Browser speech synthesis";
      finishPlayback(playback, null);
    };
    utterance.onerror = (event) => finishPlayback(playback, new Error(`Browser narration failed: ${event && event.error || "speech error"}.`));
    playback.utterance = utterance;
    lastSource = "Browser speech synthesis";
    setSpeechActive(true);
    const watchdog = setTimeout(() => finishPlayback(playback, new Error("Narration timed out before playback completed.")), Math.min(60000, Math.max(10000, text.length * 180)));
    const onFinish = playback.resolve;
    playback.resolve = (result) => {
      clearTimeout(watchdog);
      onFinish(result);
    };
    const onReject = playback.reject;
    playback.reject = (error) => {
      clearTimeout(watchdog);
      onReject(error);
    };
    synth.speak(utterance);
  }

  async function speak(text, role) {
    const cleanText = String(text || "").trim();
    if (!cleanText) throw new Error("There is no narration text to speak.");
    if (!["main", "analyst"].includes(role)) throw new Error("Unknown commentator.");
    cancel();
    const id = ++playbackId;
    if (!cloud.available) await waitForVoices();
    if (id !== playbackId) return { cancelled: true };
    return new Promise((resolve, reject) => {
      const playback = { id, resolve, reject, controller: null, audio: null, audioDone: null, objectUrl: "", utterance: null };
      activePlayback = playback;
      (async () => {
        if (cloud.available) {
          try {
            const result = await playCloud(cleanText, role, playback);
            if (result === "played") return;
            if (activePlayback !== playback) return;
            setSpeechActive(false);
          } catch (error) {
            if (activePlayback !== playback) return;
            if (playback.audio) {
              playback.audio.pause();
              playback.audio.onended = null;
              playback.audio.onerror = null;
              playback.audio = null;
              playback.audioDone = null;
              if (playback.objectUrl) URL.revokeObjectURL(playback.objectUrl);
              playback.objectUrl = "";
            }
            fallbackReason = `Azure Speech fallback: ${error.message || "cloud audio was unavailable"}`;
            console.warn("[Narration] Cloud audio failed; trying an available local English voice.", error);
          }
        } else {
          fallbackReason = cloud.reason || "Azure Speech is not configured; using browser speech when available.";
        }
        if (activePlayback !== playback || playback.id !== id) return;
        if (cloud.available) await waitForVoices();
        if (activePlayback !== playback || playback.id !== id) return;
        try {
          playBrowser(cleanText, role, playback);
        } catch (error) {
          finishPlayback(playback, error);
        }
      })();
    });
  }

  function testVoice(role) {
    return speak("Welcome to the live cricket broadcast. What a wonderful day for cricket. The bowler is ready, and the batter takes guard.", role);
  }

  if (synth && typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", refreshVoices);
  }
  window.addEventListener("pageshow", refreshVoices);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshVoices();
  });
  refreshVoices();
  refreshCloudStatus();

  window.ccNarrationVoiceManager = {
    accents: ACCENTS.slice(),
    cancel,
    diagnostics,
    getSettings: () => ({ ...settings }),
    getVoices: () => refreshVoices(),
    isAvailable: () => Boolean(cloud.available || (synth && window.SpeechSynthesisUtterance)),
    refreshCloudStatus,
    refreshVoices,
    speak,
    testVoice,
    updateSettings,
    voiceKey,
    voiceLabel,
    waitForVoices,
  };
})();
