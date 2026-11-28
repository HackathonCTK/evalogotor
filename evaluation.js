// Evaluation page: write Logo code for one task, grade it, show the results.
(function () {
  const Api = window.EvalogotorApi;
  const TB = window.TaskBrowser;
  const $ = (id) => document.getElementById(id);

  const TEXT = {
    en: {
      backToTasks: "Back to tasks",
      maxPoints: "Max points",
      yourBest: "Your best",
      yourCode: "Your code",
      clear: "Clear",
      clearConfirm: "Clear the editor?",
      editorHint: "Saved automatically in this browser. Ctrl+Enter submits.",
      submit: "Submit",
      grading: "Grading…",
      queued: "Waiting in line… (position {position})",
      gradingTest: "Grading test {current} of {total}…",
      jobLost: "The grader restarted before your result was ready. Please submit again.",
      results: "Results",
      placeholder: "Submit your code to see how it does on every test.",
      points: "points",
      testsPassed: "{passed}/{total} tests passed · {time}",
      test: "Test",
      pass: "Passed",
      fail: "Wrong drawing",
      error: "Error",
      mismatched: "{count} pixels differ",
      yourDrawing: "Your drawing",
      expected: "Expected",
      savedToAccount: "Saved to your account.",
      notSaved: "Not saved - log in before submitting to keep your results.",
      writeCodeFirst: "Write some code first.",
      taskNotFound: "Couldn't load this task. Go back to the task list and open it again.",
      reviewTitle: "Think the grader is wrong?",
      reviewHint: "If your drawing looks right but FMSLogo graded it wrong, send this submission to an admin.",
      reviewPlaceholder: "Optional note for the admin",
      requestReview: "Request admin review",
      reviewPending: "Waiting for admin review.",
      reviewApproved: "An admin approved this submission.",
      reviewRejected: "An admin already reviewed this. You can ask again.",
      reviewQueued: "Sent to the admins.",
      loginForReview: "Log in before submitting to be able to request a review.",
    },
    hr: {
      backToTasks: "Natrag na zadatke",
      maxPoints: "Maksimalni bodovi",
      yourBest: "Tvoj najbolji",
      yourCode: "Tvoj kod",
      clear: "Očisti",
      clearConfirm: "Očistiti editor?",
      editorHint: "Automatski se sprema u ovom pregledniku. Ctrl+Enter predaje.",
      submit: "Predaj",
      grading: "Ocjenjivanje…",
      queued: "Čeka u redu… (mjesto {position})",
      gradingTest: "Ocjenjuje se test {current} od {total}…",
      jobLost: "Ocjenjivač se ponovno pokrenuo prije rezultata. Molim pošalji ponovno.",
      results: "Rezultati",
      placeholder: "Predaj kod da vidiš kako prolazi na svakom testu.",
      points: "bodova",
      testsPassed: "{passed}/{total} testova prolazi · {time}",
      test: "Test",
      pass: "Prolazi",
      fail: "Pogrešan crtež",
      error: "Greška",
      mismatched: "{count} piksela se razlikuje",
      yourDrawing: "Tvoj crtež",
      expected: "Očekivano",
      savedToAccount: "Spremljeno na tvoj račun.",
      notSaved: "Nije spremljeno - prijavi se prije predaje da se rezultati spreme.",
      writeCodeFirst: "Prvo napiši kod.",
      taskNotFound: "Zadatak se nije mogao učitati. Vrati se na popis zadataka i otvori ga ponovno.",
      reviewTitle: "Misliš da je ocjena pogrešna?",
      reviewHint: "Ako crtež izgleda točno, a FMSLogo ga je krivo ocijenio, pošalji ovu predaju administratoru.",
      reviewPlaceholder: "Neobavezna napomena za admina",
      requestReview: "Zatraži provjeru",
      reviewPending: "Čeka provjeru administratora.",
      reviewApproved: "Administrator je odobrio ovu predaju.",
      reviewRejected: "Administrator je već pregledao ovo. Možeš zatražiti ponovno.",
      reviewQueued: "Poslano administratorima.",
      loginForReview: "Prijavi se prije predaje kako bi mogao/la zatražiti provjeru.",
    },
  };

  const TEMPLATE = `; Write your FMSLogo solution here.
; Define the procedure the task asks for, e.g.:
;
; TO SQUARE :SIZE
;   REPEAT 4 [FD :SIZE RT 90]
; END
`;

  let lang = TB.getLanguage();
  let editor = null;
  let task = null;          // { category, year, level, task }
  let lastResult = null;
  let timer = null;

  function t(key, vars) {
    let text = (TEXT[lang] && TEXT[lang][key]) || TEXT.en[key] || key;
    Object.entries(vars || {}).forEach(([name, value]) => {
      text = text.replace(`{${name}}`, value);
    });
    return text;
  }

  const esc = TB.escapeHtml;

  // ---------------------------------------------------------------- task ---
  function readTaskFromUrl() {
    const q = new URLSearchParams(location.search);
    const fromUrl = [q.get("competition") || q.get("category"), q.get("year"), q.get("level"), q.get("task")];
    if (fromUrl.every(Boolean)) {
      const [category, year, level, name] = fromUrl;
      localStorage.setItem("kategorija", category);
      localStorage.setItem("god", year);
      localStorage.setItem("kolo", level);
      localStorage.setItem("zadatak", name);
      return { category, year, level, task: name };
    }
    // Opened without a link (e.g. from an old bookmark): use the last selected task.
    const stored = ["kategorija", "god", "kolo", "zadatak"].map((key) => localStorage.getItem(key) || "");
    if (stored[0] && stored[1] && stored[3]) {
      return { category: stored[0], year: stored[1], level: stored[2], task: stored[3] };
    }
    return null;
  }

  function codeStorageKey() {
    // Same key the old page used, so code people saved before is still found.
    return `saved_code_${task.category}_${task.year}_${task.level}_${task.task}`;
  }

  async function loadTaskInfo() {
    const params = new URLSearchParams({ ...task, _: Date.now().toString() });
    try {
      const info = await Api.apiRequest(`/api/task_info?${params}`, { cache: "no-store" });
      $("maxPoints").textContent = info.max_points ?? "?";
      const progress = info.user_progress;
      if (progress && progress.attempt_count > 0) {
        $("bestPoints").textContent = `${progress.best_points} / ${info.max_points}`;
        $("bestBox").classList.remove("hidden");
      }
    } catch (error) {
      $("maxPoints").textContent = "?";
      if (!/Failed to fetch|reach/i.test(String(error.message))) {
        showError(Api.getFriendlyErrorMessage(error));
      }
    }
  }

  // -------------------------------------------------------------- editor ---
  function defineLogoMode() {
    const words = (list) => new RegExp(`(?:${list.join("|")})\\b`, "i");
    CodeMirror.defineSimpleMode("logo", {
      start: [
        { regex: /;.*/, token: "comment" },
        { regex: words(["TO", "END"]), token: "keyword", sol: false },
        { regex: words(["REPEAT", "IF", "IFELSE", "STOP", "OUTPUT", "OP", "MAKE", "LOCAL", "FOR", "WHILE", "FOREVER"]), token: "keyword" },
        { regex: words(["FD", "FORWARD", "BK", "BACK", "RT", "RIGHT", "LT", "LEFT", "PU", "PENUP", "PD", "PENDOWN", "CS", "CLEARSCREEN", "HT", "HIDETURTLE", "ST", "SHOWTURTLE", "HOME", "SETPOS", "SETXY", "SETX", "SETY", "SETHEADING", "SETH", "ARC", "CIRCLE", "SETPENCOLOR", "SETPC", "SETPENSIZE", "FILL", "LABEL"]), token: "builtin" },
        { regex: /:[\w.]+/, token: "variable-2" },
        { regex: /"[^\s\[\]()]*/, token: "string" },
        { regex: /-?\d+(?:\.\d+)?/, token: "number" },
        { regex: /[\[\]()]/, token: "bracket" },
      ],
      meta: { lineComment: ";" },
    });
  }

  function editorTheme() {
    return document.documentElement.classList.contains("dark") ? "dracula" : "default";
  }

  function initEditor() {
    defineLogoMode();
    editor = CodeMirror($("editor"), {
      mode: "logo",
      theme: editorTheme(),
      lineNumbers: true,
      lineWrapping: true,
      matchBrackets: true,
      autoCloseBrackets: "[]()",
      indentUnit: 2,
      tabSize: 2,
      value: (task && localStorage.getItem(codeStorageKey())) || TEMPLATE,
      extraKeys: {
        "Ctrl-Enter": submit,
        "Cmd-Enter": submit,
        "Ctrl-/": "toggleComment",
        Tab: "indentMore",
        "Shift-Tab": "indentLess",
      },
    });
    let saveTimer = null;
    editor.on("change", () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (task) localStorage.setItem(codeStorageKey(), editor.getValue());
      }, 400);
    });
  }

  // -------------------------------------------------------------- submit ---
  function setRunning(running) {
    $("submitBtn").disabled = running;
    $("runningBox").classList.toggle("hidden", !running);
    clearInterval(timer);
    if (running) {
      const started = Date.now();
      $("runningTime").textContent = "0s";
      timer = setInterval(() => {
        $("runningTime").textContent = `${Math.floor((Date.now() - started) / 1000)}s`;
      }, 1000);
    }
  }

  function showError(message) {
    $("errorBox").textContent = message;
    $("errorBox").classList.toggle("hidden", !message);
  }

  async function submit() {
    if (!task) return;
    const code = editor.getValue();
    if (!code.replace(/;.*$/gm, "").trim()) {
      showError(t("writeCodeFirst"));
      return;
    }
    showError("");
    $("resultsPlaceholder").classList.add("hidden");
    $("resultsBox").classList.add("hidden");
    setRunning(true);
    $("runningText").textContent = t("grading");
    try {
      const result = await gradeInBackground({ code, ...task });
      if (!result || result.success === false) {
        throw new Error((result && result.error) || "Grading failed.");
      }
      showResults(result);
      loadTaskInfo(); // refresh "your best"
    } catch (error) {
      showError(Api.getFriendlyErrorMessage(error));
    } finally {
      setRunning(false);
    }
  }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // The server queues the submission and answers at once; we ask for the status until
  // it's done, so long gradings never hit the tunnel's time limit.
  async function gradeInBackground(body) {
    let job;
    try {
      job = await Api.apiRequest("/api/grade", { method: "POST", body });
    } catch (error) {
      // A server that doesn't know /api/grade yet: grade the old way.
      if (Api.getFriendlyErrorMessage(error) === "Not found") {
        return Api.apiRequest("/api/run_tests", { method: "POST", body });
      }
      throw error;
    }

    const deadline = Date.now() + 20 * 60 * 1000;
    let failures = 0;
    while (Date.now() < deadline) {
      showJobState(job);
      if (job.status === "done") return job.result;
      if (job.status === "error") throw new Error(job.error || "Grading failed.");
      await sleep(1500);
      try {
        job = await Api.apiRequest(`/api/grade/${encodeURIComponent(job.job_id)}`, { cache: "no-store" });
        failures = 0;
      } catch (error) {
        if (/unknown or has expired/.test(Api.getFriendlyErrorMessage(error))) {
          throw new Error(t("jobLost"));
        }
        if (++failures >= 10) throw error; // the connection is really gone
      }
    }
    throw new Error(t("jobLost"));
  }

  function showJobState(job) {
    if (job.status === "queued") {
      $("runningText").textContent = t("queued", { position: job.position || 1 });
    } else if (job.status === "running") {
      $("runningText").textContent = t("gradingTest", { current: job.current_test || 1, total: job.total_tests });
    }
  }

  // ------------------------------------------------------------- results ---
  function formatSeconds(value) {
    const seconds = Number(value) || 0;
    return seconds < 60 ? `${seconds.toFixed(1)}s` : `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  }

  function testCard(test) {
    const status = test.status === "PASS" ? "pass" : test.status === "FAIL" ? "fail" : "error";
    const border = {
      pass: "border-green-300 dark:border-green-700",
      fail: "border-red-300 dark:border-red-700",
      error: "border-yellow-300 dark:border-yellow-700",
    }[status];
    const color = {
      pass: "text-green-700 dark:text-green-400",
      fail: "text-red-700 dark:text-red-400",
      error: "text-yellow-700 dark:text-yellow-400",
    }[status];
    const icon = { pass: "check-circle", fail: "x-circle", error: "alert-triangle" }[status];
    const image = (src, label) => `
      <figure>
        <figcaption class="text-xs text-gray-500 dark:text-gray-400 mb-1">${esc(label)}</figcaption>
        <img src="${esc(src)}" alt="${esc(label)}" loading="lazy" class="result-image max-w-full rounded-lg border border-gray-200 dark:border-gray-700" />
      </figure>`;

    return `
      <div class="rounded-xl border ${border} p-3">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 font-medium ${color}">
            <i data-lucide="${icon}" class="w-4 h-4"></i>
            ${esc(t("test"))} ${esc(test.test)} · ${esc(t(status))}
          </div>
          <div class="text-sm font-semibold">${esc(test.points || 0)} / ${esc(test.available_points ?? "?")}</div>
        </div>
        ${test.error ? `<p class="mt-1 text-sm text-gray-600 dark:text-gray-300">${esc(test.error)}</p>` : ""}
        ${test.mismatched ? `<p class="mt-1 text-sm text-gray-500 dark:text-gray-400">${esc(t("mismatched", { count: test.mismatched }))}</p>` : ""}
        ${test.generated_image || test.expected_image ? `
          <div class="mt-3 grid grid-cols-2 gap-3">
            ${test.generated_image ? image(test.generated_image, t("yourDrawing")) : "<div></div>"}
            ${test.expected_image ? image(test.expected_image, t("expected")) : ""}
          </div>` : ""}
      </div>`;
  }

  function showResults(result) {
    lastResult = result;
    const total = Number(result.total_points || 0);
    const max = Number(result.max_points || 0);
    const tests = result.results || [];

    $("scoreValue").textContent = total;
    $("scoreMax").textContent = max;
    $("scoreBar").style.width = `${max ? Math.round((total / max) * 100) : 0}%`;
    $("testsSummary").textContent = t("testsPassed", {
      passed: result.passed_tests ?? tests.filter((x) => x.status === "PASS").length,
      total: result.total_tests ?? tests.length,
      time: formatSeconds(result.fmslogo_time_seconds),
    });
    $("savedNote").textContent = result.submission ? t("savedToAccount") : t("notSaved");
    $("testList").innerHTML = tests.map(testCard).join("");
    renderReview();
    $("resultsBox").classList.remove("hidden");
    lucide.createIcons();
  }

  function renderReview() {
    const result = lastResult;
    const box = $("reviewBox");
    if (!result || Number(result.total_points) >= Number(result.max_points)) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    const submission = result.submission;
    const canRequest = Boolean(submission && submission.id);
    const status = canRequest
      ? submission.review_status || (submission.review && submission.review.status) || "none"
      : "none";

    $("reviewHint").textContent = canRequest ? t("reviewHint") : t("loginForReview");
    $("reviewReason").classList.toggle("hidden", !canRequest);
    $("reviewBtn").classList.toggle("hidden", !canRequest);
    const locked = status === "pending" || status === "approved";
    $("reviewBtn").disabled = locked;
    $("reviewReason").disabled = locked;
    $("reviewStatus").textContent =
      { pending: t("reviewPending"), approved: t("reviewApproved"), rejected: t("reviewRejected") }[status] || "";
  }

  async function requestReview() {
    const submission = lastResult && lastResult.submission;
    if (!submission || !submission.id) return;
    $("reviewBtn").disabled = true;
    try {
      const data = await Api.apiRequest(`/api/submissions/${encodeURIComponent(submission.id)}/request-review`, {
        method: "POST",
        body: { reason: $("reviewReason").value.trim() },
      });
      lastResult.submission = data.item || submission;
      renderReview();
      $("reviewStatus").textContent = t("reviewQueued");
    } catch (error) {
      $("reviewBtn").disabled = false;
      $("reviewStatus").textContent = Api.getFriendlyErrorMessage(error);
    }
  }

  // ---------------------------------------------------------- page text ---
  function applyText(newLang) {
    lang = newLang;
    $("backToTasks").textContent = t("backToTasks");
    $("maxPointsLabel").textContent = t("maxPoints");
    $("bestLabel").textContent = t("yourBest");
    $("codeTitle").textContent = t("yourCode");
    $("clearBtn").textContent = t("clear");
    $("editorHint").textContent = t("editorHint");
    $("submitText").textContent = t("submit");
    $("runningText").textContent = t("grading");
    $("resultsTitle").textContent = t("results");
    $("resultsPlaceholder").textContent = t("placeholder");
    $("pointsWord").textContent = t("points");
    $("reviewTitle").textContent = t("reviewTitle");
    $("reviewReason").placeholder = t("reviewPlaceholder");
    $("reviewBtn").textContent = t("requestReview");
    if (!task) showError(t("taskNotFound"));
    if (lastResult) showResults(lastResult);
    if (editor) editor.setOption("theme", editorTheme()); // also called after the theme toggle
  }

  // ---------------------------------------------------------------- init ---
  function init() {
    task = readTaskFromUrl();
    if (task) {
      document.title = `EVALOGOTOR - ${task.task}`;
      $("taskTitle").textContent = task.task;
      $("taskMeta").textContent = [task.category, task.year, task.level].filter(Boolean).join(" · ");
      const route = TB.pageRouteForCategory(task.category);
      $("backLink").href = route !== "tasks.html" ? route : (localStorage.getItem("taskSourcePage") || route);
    } else {
      $("taskTitle").textContent = "—";
      $("submitBtn").disabled = true;
    }

    initEditor();
    TB.setupChrome({ onLanguageChanged: applyText });

    $("submitBtn").addEventListener("click", submit);
    $("clearBtn").addEventListener("click", () => {
      if (confirm(t("clearConfirm"))) editor.setValue("");
    });
    $("reviewBtn").addEventListener("click", requestReview);

    if (task) loadTaskInfo();
  }

  init();
})();
