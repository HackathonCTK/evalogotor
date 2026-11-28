(function (global) {
  const API_BASE_STORAGE_KEY = "apiBaseUrl";
  const AUTH_SESSION_KEY = "evalogotorAuthSession";

  function normalizeBaseUrl(url) {
    return (url || "").trim().replace(/\/+$/, "");
  }

  // SECURITY: the server address must never come from the link or from storage.
  // An old "?api=<address>" debug feature let anyone craft a link that sent a
  // visitor's requests - including their login token - to a server of their
  // choice, and remembered it in localStorage. The address now comes only from
  // config.js (or the local server). Remove anything an old link left behind.
  try {
    localStorage.removeItem(API_BASE_STORAGE_KEY);
  } catch (error) {
  }

  function getApiBaseCandidates() {
    const candidates = [];
    const addCandidate = (value) => {
      const normalized = normalizeBaseUrl(value);
      if (!normalized || candidates.includes(normalized)) return;
      candidates.push(normalized);
    };

    const isLocalFrontend =
      window.location.protocol === "file:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    const configuredApiUrl = normalizeBaseUrl((global.EVALOGOTOR_CONFIG || {}).apiUrl || "");

    // Page served by the grading server itself (http://127.0.0.1:5000/...): use it.
    if (isLocalFrontend && window.location.protocol !== "file:") {
      addCandidate(window.location.origin);
    }

    addCandidate(configuredApiUrl);

    // A static host such as GitHub Pages never runs the API, so only fall back to
    // the page's own origin when no server address is configured at all.
    if (!isLocalFrontend && !configuredApiUrl) {
      addCandidate(window.location.origin);
    }

    if (isLocalFrontend) {
      addCandidate("http://127.0.0.1:5000");
      addCandidate("http://localhost:5000");
    }

    return candidates;
  }

  // The free quick tunnel gets a new address on every server start, and browsers
  // may keep an old copy of config.js for a few minutes. When the server can't be
  // reached, re-read config.js fresh once and retry if the address changed.
  // Several requests usually fail at the same moment, so they all share one
  // refresh and each retries if the address changed since it was sent.
  let configRefresh = null;

  function currentApiUrl() {
    return normalizeBaseUrl((global.EVALOGOTOR_CONFIG || {}).apiUrl || "");
  }

  function refreshConfiguredApiUrl() {
    if (window.location.protocol === "file:") return Promise.resolve();
    if (!configRefresh) {
      configRefresh = (async () => {
        try {
          const response = await fetch("config.js?t=" + Date.now(), { cache: "no-store" });
          if (!response.ok) return;
          const match = (await response.text()).match(/apiUrl\s*:\s*["']([^"']*)["']/);
          const fresh = normalizeBaseUrl(match ? match[1] : "");
          if (fresh && fresh !== currentApiUrl()) {
            global.EVALOGOTOR_CONFIG = Object.assign({}, global.EVALOGOTOR_CONFIG, { apiUrl: fresh });
          }
        } catch (error) {
        }
      })();
    }
    return configRefresh;
  }

  async function fetchFromBackend(path, options = {}) {
    const apiUrlUsed = currentApiUrl();
    try {
      return await fetchFromCandidates(path, options);
    } catch (error) {
      await refreshConfiguredApiUrl();
      if (currentApiUrl() !== apiUrlUsed) {
        return fetchFromCandidates(path, options);
      }
      throw error;
    }
  }

  async function fetchFromCandidates(path, options = {}) {
    const candidates = getApiBaseCandidates();
    let lastError = null;

    for (const baseUrl of candidates) {
      const url = `${baseUrl}${path}`;
      try {
        const response = await fetch(url, options);
        if (response.ok) {
          return response;
        }

        const body = await response.text();
        lastError = new Error(`HTTP ${response.status} from ${url}: ${body || response.statusText}`);
      } catch (error) {
        lastError = new Error(`${error.message} (${url})`);
      }
    }

    if (lastError) {
      throw lastError;
    }

    throw new Error(
      "Can't reach the EVALOGOTOR server. It may be switched off right now - please try again later."
    );
  }

  function getAuthSession() {
    try {
      const sessionValue = sessionStorage.getItem(AUTH_SESSION_KEY);
      if (sessionValue) {
        return JSON.parse(sessionValue);
      }

      const legacyValue = localStorage.getItem(AUTH_SESSION_KEY);
      if (legacyValue) {
        sessionStorage.setItem(AUTH_SESSION_KEY, legacyValue);
        localStorage.removeItem(AUTH_SESSION_KEY);
        return JSON.parse(legacyValue);
      }

      return null;
    } catch (error) {
      return null;
    }
  }

  function setAuthSession(payload) {
    const serialized = JSON.stringify(payload);
    sessionStorage.setItem(AUTH_SESSION_KEY, serialized);
    localStorage.removeItem(AUTH_SESSION_KEY);
  }

  function clearAuthSession() {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    localStorage.removeItem(AUTH_SESSION_KEY);
  }

  function getCurrentUser() {
    const session = getAuthSession();
    return session && session.user ? session.user : null;
  }

  function syncLoginButton(defaultLabel = "Login") {
    const loginBtn = document.getElementById("loginBtn");
    const loginLabel = document.getElementById("login");
    const currentUser = getCurrentUser();

    if (!loginBtn || !loginLabel) {
      return;
    }

    if (currentUser && currentUser.username) {
      loginLabel.textContent = currentUser.username;
      loginBtn.onclick = () => {
        window.location.href = "account";
      };
      loginBtn.title = "Open account";
      return;
    }

    loginLabel.textContent = defaultLabel;
    loginBtn.onclick = () => {
      window.location.href = "login";
    };
    loginBtn.title = defaultLabel;
  }

  function syncNavbarTheme(darkMode) {
    const navbar = document.getElementById("navbar");
    if (!navbar) {
      return;
    }

    const navButtons = Array.from(navbar.querySelectorAll("nav > button")).filter(
      (button) => button.id !== "loginBtn" && button.id !== "themeToggle"
    );

    navButtons.forEach((button) => {
      button.classList.remove(
        "text-gray-500",
        "text-gray-200",
        "hover:text-blue-600",
        "hover:text-white",
        "hover:bg-gray-100",
        "hover:bg-gray-700"
      );

      if (darkMode) {
        button.classList.add("text-gray-200", "hover:text-white", "hover:bg-gray-700");
      } else {
        button.classList.add("text-gray-500", "hover:text-blue-600", "hover:bg-gray-100");
      }
    });
  }

  function getFriendlyErrorMessage(error) {
    const raw = error && error.message ? String(error.message) : "Request failed";
    const jsonStart = raw.indexOf("{");

    if (jsonStart !== -1) {
      const possibleJson = raw.slice(jsonStart);
      try {
        const parsed = JSON.parse(possibleJson);
        if (parsed && typeof parsed === "object") {
          return parsed.error || parsed.message || raw;
        }
      } catch (parseError) {
      }
    }

    const httpPrefix = raw.match(/^HTTP \d+ from .*?:\s*(.+)$/);
    if (httpPrefix && httpPrefix[1]) {
      return httpPrefix[1];
    }

    return raw;
  }

  async function apiRequest(path, config = {}) {
    const {
      method = "GET",
      body,
      auth = true,
      headers = {},
      cache,
    } = config;

    const finalHeaders = { ...headers };
    if (body !== undefined && !finalHeaders["Content-Type"]) {
      finalHeaders["Content-Type"] = "application/json";
    }

    if (auth) {
      const session = getAuthSession();
      if (session && session.token && !finalHeaders["Authorization"]) {
        finalHeaders["Authorization"] = `Bearer ${session.token}`;
      }
    }

    const response = await fetchFromBackend(path, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache,
    });

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return response.json();
    }

    return response.text();
  }

  function formatDateTime(isoString) {
    try {
      return new Date(isoString).toLocaleString();
    } catch (error) {
      return isoString;
    }
  }

  global.EvalogotorApi = {
    AUTH_SESSION_KEY,
    API_BASE_STORAGE_KEY,
    fetchFromBackend,
    apiRequest,
    getAuthSession,
    getCurrentUser,
    syncLoginButton,
    syncNavbarTheme,
    setAuthSession,
    clearAuthSession,
    getFriendlyErrorMessage,
    formatDateTime,
  };
})(window);

// Friendly notice when the grading server is unreachable (e.g. switched off).
(function () {
  function showOfflineBanner() {
    if (document.getElementById("evalogotorOfflineBanner")) return;
    var bar = document.createElement("div");
    bar.id = "evalogotorOfflineBanner";
    bar.setAttribute("role", "status");
    bar.style.cssText =
      "position:fixed;left:0;right:0;bottom:0;z-index:9999;padding:10px 16px;" +
      "background:#b45309;color:#fff;font:14px/1.4 system-ui,sans-serif;text-align:center";
    bar.textContent =
      "Poslužitelj za ocjenjivanje trenutno nije dostupan. / The grading server is offline right now — tasks can be browsed, but grading and login won't work until it's back.";
    document.body.appendChild(bar);
  }

  function checkServer() {
    if (!window.EvalogotorApi || typeof window.EvalogotorApi.fetchFromBackend !== "function") return;
    var timer = setTimeout(showOfflineBanner, 8000);
    window.EvalogotorApi.fetchFromBackend("/health", { cache: "no-store" })
      .then(function () { clearTimeout(timer); })
      .catch(function () { clearTimeout(timer); showOfflineBanner(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkServer);
  } else {
    checkServer();
  }
})();
