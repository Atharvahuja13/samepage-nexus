const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const app = {
  view: "overview",
  state: null,
  map: null,
  selectedNodeId: null,
  preview: null,
  answer: null,
  scenarios: [],
  scenarioResult: null,
  history: null,
  authMode: "create",
  loading: false
};

const icons = {
  home: '<svg viewBox="0 0 20 20"><path d="m2.8 8.8 7.2-6 7.2 6v8.4h-5v-5.1H7.8v5.1h-5z"/></svg>',
  ripple: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="2"/><path d="M5.6 5.6a6.2 6.2 0 0 0 0 8.8m8.8-8.8a6.2 6.2 0 0 1 0 8.8M3.2 3.2a9.6 9.6 0 0 0 0 13.6m13.6-13.6a9.6 9.6 0 0 1 0 13.6"/></svg>',
  map: '<svg viewBox="0 0 20 20"><path d="m2.5 4.5 5-2 5 2 5-2v13l-5 2-5-2-5 2zM7.5 2.5v13m5-11v13"/></svg>',
  history: '<svg viewBox="0 0 20 20"><path d="M3.2 7.1A7 7 0 1 1 3 11m.2-7v3.8H7M10 5.5v5l3.1 1.9"/></svg>',
  radar: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.3"/><circle cx="10" cy="10" r="4.1"/><path d="m10 10 5-5M10 2.7v7.3"/></svg>',
  branches: '<svg viewBox="0 0 20 20"><circle cx="5" cy="4" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="15" cy="15" r="2"/><path d="M5 6v6a3 3 0 0 0 3 3h5m-5-6h2a3 3 0 0 0 3-3"/></svg>',
  terminal: '<svg viewBox="0 0 20 20"><rect x="2.5" y="3.2" width="15" height="13.6" rx="2"/><path d="m5.5 7 2.2 2-2.2 2m4 2h4"/></svg>',
  export: '<svg viewBox="0 0 20 20"><path d="M10 2.5v10m-3.5-3.2 3.5 3.5 3.5-3.5M3 13v3.5h14V13"/></svg>'
};

function escapeHTML(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function props(node) { return node && node.properties ? node.properties : {}; }
function nodeTitle(node) {
  const p = props(node);
  return p.title || p.name || p.value || p.id || "Untitled";
}
function nodeLabel(node) {
  return Array.isArray(node && node.labels) && node.labels.length ? node.labels[0] : "Record";
}
function titleCase(value) {
  return String(value || "").replaceAll("_", " ").toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}
function dateLabel(value) {
  if (!value) return "No date";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function initials(name) {
  return String(name || "?").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}
function button(label, action, extraClass, attrs) {
  return '<button type="button" class="' + escapeHTML(extraClass || "secondary-button") + '" data-action="' + escapeHTML(action) + '"' + (attrs || "") + '>' + label + '</button>';
}
function postOptions(body) {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) };
}

function setFormBusy(form, busy, label) {
  const submit = document.querySelector('button[form="' + form.id + '"]') || form.querySelector('button[type="submit"]');
  form.setAttribute("aria-busy", busy ? "true" : "false");
  if (!submit) return;
  if (busy) {
    submit.dataset.originalLabel = submit.textContent;
    submit.textContent = label || "Saving…";
    submit.disabled = true;
  } else {
    submit.textContent = submit.dataset.originalLabel || submit.textContent;
    delete submit.dataset.originalLabel;
    submit.disabled = false;
  }
}

async function api(url, options) {
  const response = await fetch(url, Object.assign({ credentials: "same-origin" }, options || {}));
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "The local app could not complete that request.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function toast(message, tone) {
  const root = $("#toast-root");
  const item = document.createElement("div");
  item.className = "toast" + (tone ? " " + tone : "");
  item.textContent = message;
  root.append(item);
  window.setTimeout(() => item.remove(), 4200);
}

function showAuth(errorText) {
  $("#app-shell").hidden = true;
  $("#auth-screen").hidden = false;
  if (errorText) {
    $("#auth-error").textContent = errorText;
    $("#auth-error").hidden = false;
  } else {
    $("#auth-error").hidden = true;
  }
  syncAuthMode();
}

function syncAuthMode() {
  const creating = app.authMode === "create";
  $("#auth-title").textContent = creating ? "Start with the sample" : "Welcome back";
  $("#auth-subtitle").textContent = creating
    ? "Explore the ripple in a realistic project graph, or create a private local workspace."
    : "Sign in to reopen your private workspace on this device.";
  $("#auth-toggle-text").textContent = creating ? "Already have a workspace?" : "New to Nexus?";
  $("#auth-toggle").textContent = creating ? "Sign in" : "Create workspace";
  $("#auth-submit").innerHTML = creating ? "Create a private workspace <span>→</span>" : "Sign in to your workspace <span>→</span>";
  $("#name-field").hidden = !creating;
  $("#open-demo").hidden = !creating;
  $("#password-label").textContent = creating ? "Create a password" : "Password";
  $("#auth-password").autocomplete = creating ? "new-password" : "current-password";
  $("#auth-password").placeholder = creating ? "At least 12 characters" : "Your workspace password";
  $("#auth-hint").textContent = creating
    ? "Your password is stored only as a salted hash on this device."
    : "Your workspace and graph stay on this device.";
}

async function openWorkspace() {
  try {
    app.state = await api("/api/state");
    $("#auth-screen").hidden = true;
    $("#app-shell").hidden = false;
    $("#workspace-title").textContent = app.state.workspaceName || props(app.state.project).title || "Workspace";
    $("#breadcrumb-workspace").textContent = app.state.workspaceName || props(app.state.project).title || "Workspace";
    $("#user-name").textContent = app.state.identity.name;
    $("#user-avatar").textContent = initials(app.state.identity.name);
    $("#top-avatar").textContent = initials(app.state.identity.name);
    $("#user-role").textContent = app.state.identity.demo ? "Sample teammate" : "Workspace member";
    renderPeople();
    renderPage();
  } catch (error) {
    if (error.status === 401) {
      showAuth();
      return;
    }
    showAuth("Could not reach the local workspace. Start the Nexus server and refresh this page. " + error.message);
  }
}

async function refreshState() {
  app.state = await api("/api/state");
  $("#workspace-title").textContent = app.state.workspaceName || props(app.state.project).title || "Workspace";
  $("#breadcrumb-workspace").textContent = app.state.workspaceName || props(app.state.project).title || "Workspace";
  $("#user-name").textContent = app.state.identity.name;
  $("#user-avatar").textContent = initials(app.state.identity.name);
  $("#top-avatar").textContent = initials(app.state.identity.name);
  renderPeople();
}

function renderPeople() {
  const people = app.state && app.state.people || [];
  $("#sidebar-people").innerHTML = people.slice(0, 5).map((person, index) => {
    const p = props(person);
    const colors = ["orange", "", "purple", "green"];
    return '<div class="sidebar-person"><span class="avatar ' + colors[index % colors.length] + '">' + escapeHTML(p.initials || initials(p.name)) + '</span><span>' + escapeHTML(p.name) + '</span><small class="person-role">' + escapeHTML(p.role || "") + '</small></div>';
  }).join("");
}

function setIcons() {
  $$("[data-icon]").forEach((element) => {
    element.innerHTML = icons[element.dataset.icon] || "";
  });
}

function openView(view) {
  app.view = view;
  app.preview = null;
  app.answer = null;
  app.scenarioResult = null;
  app.history = null;
  $("#sidebar").classList.remove("open");
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  if (view === "map") loadMap().then(renderPage).catch(showPageError);
  if (view === "radar") scanRadar().then(renderPage).catch(showPageError);
  if (view === "simulator") loadScenarios().then(renderPage).catch(showPageError);
  renderPage();
}

function showPageError(error) {
  toast(error.message || "The page could not load.", "error");
}

function header(eyebrow, title, description, actions) {
  return '<div class="page-header"><div class="page-heading"><div class="eyebrow">' + escapeHTML(eyebrow) + '</div><h1>' + escapeHTML(title) + '</h1><p>' + escapeHTML(description) + '</p></div><div class="page-actions">' + (actions || "") + '</div></div>';
}

function renderPage() {
  const page = $("#page-content");
  if (!app.state) return;
  const names = { overview: "Overview", ripple: "Decision ripple", map: "Understanding map", decisions: "Decision history", radar: "Contradiction radar", simulator: "Alternate realities" };
  $("#breadcrumb-page").textContent = names[app.view] || "Overview";
  $("#nav-conflict-count").textContent = String((app.state.contradictions || []).filter((item) => props(item).status === "open").length);
  $("#nav-impact-badge").textContent = String((app.state.tasks || []).length).padStart(2, "0");
  if (app.view === "overview") page.innerHTML = renderOverview();
  else if (app.view === "ripple") page.innerHTML = renderRipplePage();
  else if (app.view === "map") page.innerHTML = renderMapPage();
  else if (app.view === "decisions") page.innerHTML = renderDecisionsPage();
  else if (app.view === "radar") page.innerHTML = renderRadarPage();
  else if (app.view === "simulator") page.innerHTML = renderSimulatorPage();
  else page.innerHTML = renderOverview();
  if (app.view === "overview") bindGraphAsk();
}

function getCounts() {
  const counts = {};
  for (const row of app.state.counts || []) counts[row.label] = Number(row.count || 0);
  return counts;
}

function renderOverview() {
  const project = props(app.state.project);
  const decisions = app.state.decisions || [];
  const tasks = app.state.tasks || [];
  const people = app.state.people || [];
  const firstDecisionTitle = decisions[0] ? props(decisions[0]).title : "";
  const askPlaceholder = firstDecisionTitle
    ? `What work depends on ${firstDecisionTitle}?`
    : "Ask about an exact decision or task title";
  const openConflicts = (app.state.contradictions || []).filter((item) => props(item).status === "open");
  const graphCounts = getCounts();
  const completed = tasks.filter((task) => props(task).status === "done").length;
  const counts = graphCounts.Decision || decisions.length;
  const overviewActions = button("Add decision", "create-decision", "secondary-button") +
    button("Add task", "create-task", "primary-button") +
    button("Inspect the graph", "inspector", "secondary-button");
  const taskRows = tasks.slice(0, 5).map((task) => {
    const p = props(task);
    return '<tr><td><span class="task-state ' + escapeHTML(p.status || "planned") + '"></span><span class="task-title">' + escapeHTML(p.title) + '</span></td><td>' + escapeHTML(p.owner || "Unassigned") + '</td><td>' + escapeHTML(dateLabel(p.dueAt)) + '</td><td><span class="status-chip ' + escapeHTML(p.status || "planned") + '">' + escapeHTML(titleCase(p.status || "planned")) + '</span></td></tr>';
  }).join("");
  const notifications = (app.state.notifications || []).slice(0, 3);
  const noticeHtml = notifications.length ? notifications.map((notice) => {
    const p = props(notice);
    return '<div class="notification-row"><span class="notification-icon">↗</span><div class="notification-copy"><strong>' + escapeHTML(p.title || "Project update") + '</strong><small>' + escapeHTML(p.body || "A connected decision has changed.") + '</small></div>' + (p.status === "acknowledged" ? '<span class="status-label">Acknowledged</span>' : button("Review", "ack-notification", "soft-button", ' data-id="' + escapeHTML(notice.id) + '"')) + '</div>';
  }).join("") : '<div class="empty-inline">No pending notifications for this account.</div>';
  return header("PROJECT PULSE", project.title || app.state.workspaceName || "Your workspace", "A live view of the decisions, dependencies, and commitments connected in this Relate graph.", overviewActions) +
    '<div class="hero-card"><div class="hero-copy"><span class="hero-tag">CONNECTED CONTEXT</span><h2>One decision can change the shape of the work.</h2><p>Preview the real dependency paths before updating a decision. Each impact carries the evidence and certainty that support it.</p><div class="hero-actions">' +
    button("Trace a decision", "navigate", "primary-button", ' data-view="ripple"') + button("Ask the graph", "navigate", "secondary-button", ' data-view="overview" data-focus="ask"') +
    '</div></div><div class="hero-side"><div class="hero-side-label">DECISION RIPPLE</div><div class="ripple-preview"><div class="ripple-preview-top"><span class="decision-orb"></span><span><strong>' + escapeHTML(decisions[0] ? props(decisions[0]).title : "No decisions yet") + '</strong><small>' + escapeHTML(decisions[0] ? props(decisions[0]).value : "Add project context") + '</small></span></div><div class="hero-path"><span>Decision</span><i></i><span>Assumption</span><i></i><span>Task</span></div><div class="hero-stat"><span class="hero-stat-number">' + escapeHTML(String(tasks.length)) + '</span><span class="hero-stat-copy">work items linked to project decisions</span></div></div></div></div>' +
    '<div class="kpi-grid"><div class="kpi-card"><div class="kpi-top"><span class="kpi-icon blue">◇</span><span class="section-label">ACTIVE DECISIONS</span></div><div class="kpi-value"><strong>' + escapeHTML(String(counts)) + '</strong><span class="kpi-caption">in this workspace</span></div></div><div class="kpi-card"><div class="kpi-top"><span class="kpi-icon accent-orange">↗</span><span class="section-label">CONNECTED TASKS</span></div><div class="kpi-value"><strong>' + escapeHTML(String(tasks.length)) + '</strong><span class="kpi-caption">' + escapeHTML(String(completed)) + ' complete</span></div></div><div class="kpi-card"><div class="kpi-top"><span class="kpi-icon accent-red">!</span><span class="section-label">OPEN CONFLICTS</span></div><div class="kpi-value"><strong>' + escapeHTML(String(openConflicts.length)) + '</strong><span class="kpi-caption">need a team decision</span></div></div><div class="kpi-card"><div class="kpi-top"><span class="kpi-icon accent-purple">◎</span><span class="section-label">TEAM MEMBERS</span></div><div class="kpi-value"><strong>' + escapeHTML(String(people.length)) + '</strong><span class="kpi-caption">in the project graph</span></div></div></div>' +
    '<div class="overview-split"><section class="panel"><div class="panel-header"><div><div class="panel-title">Work in motion</div><div class="panel-subtitle">Tasks connected to this project graph</div></div>' + button("View map", "navigate", "panel-link", ' data-view="map"') + '</div><div class="table-wrap"><table class="task-table"><thead><tr><th>WORK ITEM</th><th>OWNER</th><th>DUE</th><th>STATUS</th></tr></thead><tbody>' + (taskRows || '<tr><td colspan="4" class="empty-inline">No tasks are connected yet.</td></tr>') + '</tbody></table></div></section><section class="panel"><div class="panel-header"><div><div class="panel-title">Needs your attention</div><div class="panel-subtitle">Notifications linked to this identity</div></div><span class="status-label"><i></i> Local</span></div><div class="notifications-list">' + noticeHtml + '</div></section></div>' +
    '<div class="lower-grid"><section class="panel ask-card" id="overview-ask"><div class="panel-header"><div><div class="panel-title">Ask the graph</div><div class="panel-subtitle">Answers use workspace records and relationships, with evidence shown when it is stored.</div></div><span class="certainty-chip confirmed">GRAPH RULES</span></div><form class="ask-form" data-form="ask"><label class="ask-input"><span class="sr-only">Your project question</span><input id="overview-question" name="question" aria-describedby="graph-question-guidance" placeholder="' + escapeHTML(askPlaceholder) + '" minlength="6" required><button class="primary-small" type="submit">Ask →</button></label></form><p id="graph-question-guidance" class="ask-guidance subtle-note">For a ripple, name the exact current decision title: “What work depends on ' + escapeHTML(firstDecisionTitle || "[exact decision title]") + '?” or “If we change ' + escapeHTML(firstDecisionTitle || "[exact decision title]") + ' to [new value]?” You can also ask which deadlines conflict or who owns a task by its exact title. Unsupported or unmatched questions are declined with a reason.</p>' + renderAnswer() + '<p class="assistant-note">This uses bounded graph rules, not an LLM. Answers and abstentions are based on connected workspace records.</p></section><section class="panel"><div class="panel-header"><div><div class="panel-title">Graph at a glance</div><div class="panel-subtitle">Persistent local Relate store</div></div>' + button("Inspect", "inspector", "panel-link") + '</div><div class="member-list">' + (app.state.counts || []).slice(0, 5).map((row) => '<div class="member-row"><span class="node-type">' + escapeHTML(titleCase(row.label)) + '</span><span class="member-bar"><i style="width:' + escapeHTML(String(Math.min(100, (Number(row.count) / Math.max(1, graphCounts.Decision || 1)) * 14))) + '%"></i></span><strong class="member-stat">' + escapeHTML(String(row.count)) + '</strong></div>').join("") + '</div><div class="store-path"><span>Store</span><strong>' + escapeHTML(app.state.graph && app.state.graph.path ? app.state.graph.path.split("/").slice(-1)[0] : "Workspace .rl file") + '</strong></div></section></div>';
}

function supportedQuestionExamples(answer) {
  const firstDecision = (app.state.decisions || [])[0];
  const firstTask = (app.state.tasks || [])[0];
  const decisionTitle = firstDecision ? props(firstDecision).title : "";
  const taskTitle = firstTask ? props(firstTask).title : "";
  const serverQuestions = Array.isArray(answer.suggestedQuestions)
    ? answer.suggestedQuestions.map((item) => typeof item === "string" ? item : item?.question)
      .filter((item) => typeof item === "string" && item.trim())
      .map((item) => item.replace(/\[exact decision title\]/gi, decisionTitle || "[exact decision title]").replace(/\[exact task title\]/gi, taskTitle || "[exact task title]"))
      .filter((item) => !/\[exact (?:decision|task) title\]/i.test(item))
    : [];
  if (serverQuestions.length) return [...new Set(serverQuestions)].slice(0, 3);
  const questions = [];
  if (decisionTitle) questions.push(`What work depends on ${decisionTitle}?`);
  if (taskTitle) questions.push(`Who owns ${taskTitle}?`);
  questions.push("Are there any active conflicts in this workspace?");
  return questions.slice(0, 3);
}

function askQuestionButton(question) {
  return button(escapeHTML(question), "ask-suggestion", "ask-suggestion soft-button", ' data-question="' + escapeHTML(question) + '"');
}

function renderAnswer() {
  if (!app.answer) return "";
  const answer = app.answer;
  if (answer.status === "loading") {
    return '<div class="ask-answer ask-loading" role="status" aria-live="polite"><strong>CHECKING THE GRAPH</strong><p>' + escapeHTML(answer.answer || "Checking connected decisions and their evidence…") + '</p></div>';
  }
  const abstained = answer.status === "abstained" || answer.abstained === true;
  const evidence = answer.evidence || [];
  const impacts = answer.impacts || [];
  const reasonCopy = {
    unsupported_question: "I couldn't match that wording to a supported graph rule.",
    no_matching_decision: "I couldn't match the question to a current decision in this workspace.",
    no_decisions: "There are no recorded decisions to trace yet. Add one and connect tasks first."
  }[answer.reason] || answer.reasonMessage || "Try a question about a recorded decision, a proposed decision change, or a structured deadline conflict.";
  const suggestions = abstained ? supportedQuestionExamples(answer) : [];
  const outcomeTitle = abstained
    ? "NO GRAPH ANSWER"
    : answer.intentLabel || (answer.intent ? titleCase(String(answer.intent).replaceAll("_", " ")) : "GRAPH-RULE ANSWER");
  const answerText = answer.answer || (abstained ? reasonCopy : "The graph returned no answer.");
  const followUpReason = answer.reasonMessage || reasonCopy;
  const actionLabels = {
    decision_ripple: "Trace downstream work for a recorded decision",
    conflict_scan: "Check structured active decision conflicts and shared task deadlines",
    conflict_check: "Check for structured conflicts in decisions and task deadlines",
    owner_lookup: "Find the recorded owner for a task",
    task_owner_lookup: "Find the recorded owner for a task"
  };
  const supportedActions = Array.isArray(answer.supportedActions)
    ? answer.supportedActions.map((item) => typeof item === "string" ? (actionLabels[item] || item) : item?.label || actionLabels[item?.id || item?.action]).filter((item) => typeof item === "string" && item.trim())
    : [actionLabels.decision_ripple, actionLabels.task_owner_lookup, actionLabels.conflict_check];
  const facts = Array.isArray(answer.facts) ? answer.facts : [];
  const factCards = facts.map((fact) => {
    const certainty = fact.certainty === "confirmed" ? "confirmed" : "inferred";
    const owner = fact.ownerName || fact.personName || "Person";
    const task = fact.taskTitle || fact.targetTitle || "Task";
    const relationship = fact.relationship || "RELATED_TO";
    const pathLabel = relationship === "OWNS" ? owner + " —OWNS→ " + task : owner + " —" + relationship + "→ " + task;
    const ids = (fact.ownerPersonId || fact.personId ? "Person ID: " + (fact.ownerPersonId || fact.personId) : "") + (fact.taskId ? (fact.ownerPersonId || fact.personId ? " · " : "") + "Task ID: " + fact.taskId : "");
    return '<div class="impact-row"><span class="certainty-chip ' + certainty + '">' + escapeHTML(certainty.toUpperCase()) + '</span><div class="impact-row-copy"><strong>' + escapeHTML(pathLabel) + '</strong><small>' + escapeHTML(ids || "Recorded graph relationship") + '</small></div></div>';
  }).join("");
  return '<div class="ask-answer' + (abstained ? " ask-abstained" : "") + '" role="status" aria-live="polite"><strong>' + escapeHTML(outcomeTitle) + '</strong><p>' + escapeHTML(answerText) + '</p>' +
    (abstained ? (followUpReason && followUpReason !== answerText ? '<p class="ask-abstain-reason">' + escapeHTML(followUpReason) + '</p>' : "") + (supportedActions.length ? '<div class="ask-supported-actions"><b>Supported checks</b><ul>' + supportedActions.map((item) => '<li>' + escapeHTML(item) + '</li>').join("") + '</ul></div>' : '') + '<div class="ask-followups"><b>Try one of these</b>' + suggestions.map(askQuestionButton).join("") + '</div><small class="ask-no-action">No downstream impact path was followed for this question; no unrelated results are shown.</small>' :
      (factCards ? '<div class="ask-evidence" aria-label="Graph facts and relationship certainty">' + factCards + '</div>' : "") +
      (impacts.length ? '<div class="ask-evidence">' + impacts.slice(0, 4).map((impact) => '<span class="impact-node">' + escapeHTML(impact.title) + ' · ' + escapeHTML(String(impact.hops)) + ' hop' + (impact.hops === 1 ? "" : "s") + '</span>').join("") + '</div>' : "") +
      (evidence.length ? '<div class="evidence-quotes">' + evidence.map((item) => '<blockquote><b>' + escapeHTML(item.properties ? item.properties.title : item.title || "Evidence") + '</b><span>' + escapeHTML(item.properties ? item.properties.quote || "" : item.quoteA || "") + '</span>' + (item.quoteB ? '<span>' + escapeHTML(item.quoteB) + '</span>' : "") + '</blockquote>').join("") + '</div>' : "") +
      '<details class="reason-note"><summary>How this answer was found</summary><p>Mode: ' + escapeHTML(answer.mode || "graph-rule") + (answer.intent ? ' · Intent: ' + escapeHTML(String(answer.intent).replaceAll("_", " ")) : '') + '. The answer was derived from a Relate query and graph rules; it is not an LLM-generated summary.</p><code>' + escapeHTML(answer.query || "") + '</code></details>') + '</div>';
}

async function askGraphQuestion(question) {
  const cleanQuestion = String(question || "").trim();
  if (cleanQuestion.length < 6) throw new Error("Ask a project question in a full sentence.");
  app.lastQuestion = cleanQuestion;
  app.answer = { status: "loading", answer: "Checking connected decisions and their evidence…" };
  renderPage();
  try {
    app.answer = await api("/api/graph/ask", postOptions({ question: cleanQuestion }));
    app.lastQuery = app.answer.query || null;
    renderPage();
  } catch (error) {
    app.answer = null;
    renderPage();
    throw error;
  }
}

function decisionsForSelect(selectedId) {
  return (app.state.decisions || []).map((decision) => {
    const p = props(decision);
    return '<option value="' + escapeHTML(decision.id) + '"' + (decision.id === selectedId ? " selected" : "") + '>' + escapeHTML(p.title + " — " + p.value) + '</option>';
  }).join("");
}

function renderRipplePage() {
  const currentDecision = (app.state.decisions || [])[0];
  if (!currentDecision) {
    return header("DECISION RIPPLE", "See what changes before it changes.", "Start by recording the decision your team is making. Then connect the work that depends on it.", button("Add a decision", "create-decision", "primary-button")) +
      '<div class="panel empty-state authoring-empty"><strong>No decisions in this workspace yet</strong><p>Add a decision with its topic and rationale. You can attach downstream tasks next.</p></div>';
  }
  const selected = currentDecision && props(currentDecision);
  const preview = app.preview;
  return header("DECISION RIPPLE", "See what changes before it changes.", "Choose a decision and test a new value. Nexus traverses the stored dependency edges and shows each affected record with its evidence.", button("Open map", "navigate", "secondary-button", ' data-view="map"')) +
    '<div class="ripple-layout"><section class="panel"><div class="panel-header"><div><div class="panel-title">Test a decision change</div><div class="panel-subtitle">Preview runs against the current persistent graph.</div></div><span class="certainty-chip confirmed">LIVE RELATE QUERY</span></div><form class="form-panel" data-form="ripple"><label class="field-input"><span>Decision to change</span><select class="form-control" id="ripple-decision" name="decisionId" required>' + decisionsForSelect(currentDecision && currentDecision.id) + '</select></label><label class="field-input"><span>Proposed value</span><input class="form-control" id="ripple-value" name="value" minlength="3" maxlength="240" required value="' + escapeHTML(selected && selected.value || "") + '" placeholder="Enter the new decision"></label><div class="field-note">This is a private preview. The current decision stays unchanged until you review the paths and confirm.</div><button class="primary-button" type="submit">Preview downstream impact <span>→</span></button></form></section><section class="panel ripple-results">' + (preview ? renderRippleResult(preview) : '<div class="empty-state"><div class="empty-state-icon">↗</div><h3>Your impact paths will appear here</h3><p>Enter a proposed value, then preview. Nexus follows the real graph backward from decisions because dependent work points toward what it depends on.</p><div class="certainty-legend"><span class="legend-item"><i class="legend-swatch confirmed"></i>Confirmed</span><span class="legend-item"><i class="legend-swatch inferred"></i>Inferred</span></div></div>') + '</section></div>';
}

function renderPath(path) {
  if (!Array.isArray(path) || !path.length) return '<span class="subtle-note">No path detail was returned.</span>';
  const nodes = path.filter((item) => item && item.kind === "node");
  const relationships = path.filter((item) => item && item.kind === "relationship");
  const out = [];
  nodes.forEach((node, index) => {
    out.push('<span class="path-node-pill ' + escapeHTML((node.labels || [])[0] || "node") + '"><small>' + escapeHTML((node.labels || ["Record"])[0]) + '</small>' + escapeHTML(node.title || node.properties && (node.properties.title || node.properties.name || node.properties.value) || node.id) + '</span>');
    if (relationships[index]) {
      const rel = relationships[index];
      const next = nodes[index + 1];
      const arrow = next && rel.sourceId === node.id ? "→" : "←";
      const certainty = rel.properties && rel.properties.certainty || "confirmed";
      out.push('<span class="path-arrow ' + escapeHTML(certainty) + '" title="' + escapeHTML(certainty) + '">' + arrow + ' ' + escapeHTML(rel.type) + '</span>');
    }
  });
  return '<div class="path-chain">' + out.join("") + '</div>';
}

function renderRippleResult(result) {
  const impacts = result.impacts || [];
  const evidenceById = new Map((result.evidence || []).map((item) => [item.id, props(item)]));
  const rows = impacts.map((impact) => {
    const source = (impact.evidenceIds || []).map((id) => evidenceById.get(id)).filter(Boolean);
    return '<article class="impact-row"><div class="impact-row-copy"><div class="impact-row-top"><strong>' + escapeHTML(impact.title) + '</strong><span class="status-chip ' + escapeHTML(impact.impactState) + '">' + escapeHTML(titleCase(impact.impactState)) + '</span></div><div class="impact-row-meta"><span>' + escapeHTML((impact.labels || ["Record"])[0]) + '</span><span>' + escapeHTML(String(impact.hops)) + ' hop' + (impact.hops === 1 ? "" : "s") + '</span><span class="certainty-chip ' + escapeHTML(impact.certainty) + '">' + escapeHTML(titleCase(impact.certainty)) + (impact.certainty === "inferred" && Number.isFinite(impact.confidence) ? " · " + Math.round(impact.confidence * 100) + "%" : "") + '</span></div>' + renderPath(impact.path) + (source.length ? '<div class="path-evidence">' + source.map((item) => '<span><b>' + escapeHTML(item.title) + '</b> “' + escapeHTML(item.quote || "Evidence record") + '”</span>').join("") + '</div>' : "") + '</div></article>';
  }).join("");
  return '<div class="result-hero"><div><div class="eyebrow">RELATE TRAVERSAL COMPLETE</div><h3>' + escapeHTML(props(result.decision).title || "Decision") + '</h3><p>Testing <strong>' + escapeHTML(result.proposedValue) + '</strong></p></div><span class="metric-pill">' + escapeHTML(String(result.elapsedMs || 0)) + ' ms</span></div><div class="result-metrics"><div><strong>' + escapeHTML(String(result.totalCount)) + '</strong><span>connected records</span></div><div><strong>' + escapeHTML(String(result.hiddenCount)) + '</strong><span>multi-hop</span></div><div><strong>' + escapeHTML(String(result.reworkCount)) + '</strong><span>expected mismatch</span></div><div><strong>' + escapeHTML(String(result.inferredCount)) + '</strong><span>inferred paths</span></div></div><div class="impact-list">' + (rows || '<div class="empty-inline">No downstream records are connected to this decision.</div>') + '</div><details class="reason-note"><summary>Inspect the exact traversal direction</summary><p>Tasks point to the decision they depend on, so this query starts at the decision and follows those relationships backward. This result is from the actual Relate query below.</p><code>' + escapeHTML(result.query || "") + '</code></details>' + (impacts.length ? '<div class="ripple-confirm-actions">' + button("Change decision with this value", "confirm-change", "primary-button") + '<span>Nothing has changed yet.</span></div>' : "") + '</div>';
}

async function loadMap() {
  app.map = await api("/api/map");
  if (!app.selectedNodeId && app.map.nodes.length) app.selectedNodeId = app.map.nodes[0].id;
}

function mapPosition(nodes) {
  const groupOrder = ["Project", "Person", "Decision", "Assumption", "Task", "Artifact", "Contradiction", "Notification", "Scenario", "Acknowledgement"];
  const grouped = new Map();
  nodes.forEach((node) => {
    const label = nodeLabel(node);
    if (!grouped.has(label)) grouped.set(label, []);
    grouped.get(label).push(node);
  });
  const positions = new Map();
  const labels = Array.from(grouped.keys()).sort((a, b) => {
    const ai = groupOrder.indexOf(a); const bi = groupOrder.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.localeCompare(b);
  });
  labels.forEach((label, column) => {
    const list = grouped.get(label).slice().sort((a, b) => nodeTitle(a).localeCompare(nodeTitle(b)));
    list.forEach((node, row) => positions.set(node.id, { x: 95 + column * 170, y: 70 + row * 88, column, row }));
  });
  return { positions, labels };
}

function renderMapPage() {
  if (!app.map) return header("SHARED UNDERSTANDING MAP", "Your project, connected.", "Loading nodes and relationships from the local Relate store.") + '<div class="loading-state"><div class="loader"></div><p>Reading graph records…</p></div>';
  const allNodes = app.map.nodes || [];
  const limit = 42;
  const nodes = allNodes.slice(0, limit);
  const nodeIds = new Set(nodes.map((node) => node.id));
  const { positions, labels } = mapPosition(nodes);
  const edges = (app.map.edges || []).filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  const edgeSvg = edges.map((edge) => {
    const from = positions.get(edge.source); const to = positions.get(edge.target);
    return from && to ? '<path class="nexus-map-edge" d="M ' + from.x + ' ' + from.y + ' L ' + to.x + ' ' + to.y + '" data-edge-type="' + escapeHTML(edge.type) + '"><title>' + escapeHTML(edge.type + ": " + edge.source + " → " + edge.target) + '</title></path>' : "";
  }).join("");
  const nodeSvg = nodes.map((node) => {
    const pos = positions.get(node.id); const selected = app.selectedNodeId === node.id;
    return '<g class="nexus-map-node ' + (selected ? "selected" : "") + '" data-action="select-map-node" data-id="' + escapeHTML(node.id) + '" tabindex="0" role="button" aria-label="' + escapeHTML(nodeLabel(node) + ": " + nodeTitle(node)) + '" transform="translate(' + pos.x + ' ' + pos.y + ')"><rect x="-64" y="-25" width="128" height="50" rx="11"></rect><text class="nexus-node-type" x="0" y="-7" text-anchor="middle">' + escapeHTML(nodeLabel(node).toUpperCase()) + '</text><text class="nexus-node-title" x="0" y="10" text-anchor="middle">' + escapeHTML(String(nodeTitle(node)).slice(0, 20)) + (String(nodeTitle(node)).length > 20 ? "…" : "") + '</text></g>';
  }).join("");
  const maxX = Math.max(650, labels.length * 170 + 30);
  const maxY = Math.max(460, ...nodes.map((node) => (positions.get(node.id) || {}).y || 0) + 70);
  const visibleNode = nodes.find((node) => node.id === app.selectedNodeId) || nodes[0];
  const detail = visibleNode ? '<div class="map-detail-top"><span class="node-type">' + escapeHTML(nodeLabel(visibleNode)) + '</span><h3>' + escapeHTML(nodeTitle(visibleNode)) + '</h3></div>' + Object.entries(props(visibleNode)).filter(([key]) => !["id", "title", "name"].includes(key)).slice(0, 6).map(([key, value]) => '<div class="detail-field"><span>' + escapeHTML(titleCase(key)) + '</span><strong>' + escapeHTML(typeof value === "object" ? JSON.stringify(value) : String(value)) + '</strong></div>').join("") + '<div class="detail-type">Record ID · ' + escapeHTML(visibleNode.id) + '</div>' : '<div class="empty-inline">This workspace has no graph nodes yet.</div>';
  return header("SHARED UNDERSTANDING MAP", "Your project, connected.", "Select a record to inspect its stored properties. Lines represent relationships returned by Relate.", button("Ask the graph", "navigate", "secondary-button", ' data-view="overview" data-focus="ask"')) +
    '<div class="map-layout"><section class="panel graph-panel"><div class="map-controls"><span class="legend-item"><i class="legend-swatch confirmed"></i>Confirmed relation</span><span class="legend-item"><i class="legend-swatch inferred"></i>Inferred relation</span><span class="map-visible-count">' + escapeHTML(String(nodes.length)) + ' of ' + escapeHTML(String(allNodes.length)) + ' records</span></div><div class="graph-canvas"><svg class="nexus-graph-svg" viewBox="0 0 ' + maxX + ' ' + maxY + '" role="img" aria-label="Interactive project knowledge graph">' + edgeSvg + nodeSvg + '</svg></div><div class="map-legend">' + labels.map((label) => '<span class="legend-item"><i class="legend-swatch ' + escapeHTML(label.toLowerCase()) + '"></i>' + escapeHTML(label) + '</span>').join("") + '</div>' + (allNodes.length > limit ? '<div class="subtle-note">Showing the first ' + limit + ' records to keep this view readable. The full persistent graph remains available to inspect.</div>' : "") + '</section><aside class="panel map-detail">' + detail + '</aside></div>';
}

function renderDecisionsPage() {
  const decisions = app.state.decisions || [];
  const active = app.history && app.history.current || decisions[0];
  const history = app.history && app.history.items || [];
  const timeline = history.slice().sort((a, b) => Number(props(a).version || 0) - Number(props(b).version || 0)).map((item, index) => {
    const p = props(item);
    const approval = p.approvedBy
      ? '<small class="approval-record">Approved by ' + escapeHTML(p.approvedBy) + (p.approvedAt ? ' · ' + escapeHTML(dateLabel(p.approvedAt)) : '') + '</small>'
      : '';
    return '<div class="timeline-row ' + (p.current ? "timeline-current" : "timeline-old") + '"><span class="timeline-node"></span><div class="timeline-copy"><div><strong>Version ' + escapeHTML(String(p.version || index + 1)) + ' · ' + escapeHTML(p.status || "recorded") + '</strong><span>' + escapeHTML(dateLabel(p.updatedAt)) + '</span></div><h3>' + escapeHTML(p.value) + '</h3><p>' + escapeHTML(p.reason || p.quote || "No rationale was attached to this version.") + '</p><small>Proposed by ' + escapeHTML(p.proposedBy || "Unknown") + '</small>' + approval + '</div></div>';
  }).join("");
  const activeProperties = props(active);
  const canApprove = activeProperties.current === true && activeProperties.status === "proposed";
  const pageActions = button("Add decision", "create-decision", "secondary-button") +
    (canApprove ? button("Approve proposal", "approve-decision", "primary-button", ' data-id="' + escapeHTML(active.id) + '"') : "");
  return header("DECISION TIME MACHINE", "The history behind the call.", "Each decision change creates a new version and keeps the superseded value, rationale, and approval record in the graph.", pageActions) +
    '<div class="two-col"><section class="panel"><div class="panel-header"><div><div class="panel-title">Current decisions</div><div class="panel-subtitle">Choose a chain to review its history</div></div></div><div class="decision-list">' + (decisions.length ? decisions.map((decision) => {
      const p = props(decision);
      return '<button type="button" class="decision-item ' + (active && active.id === decision.id ? "selected" : "") + '" data-action="load-history" data-id="' + escapeHTML(decision.id) + '"><span class="decision-orb"></span><span class="decision-item-main"><strong>' + escapeHTML(p.title) + '</strong><small>' + escapeHTML(p.value) + '</small></span><span class="decision-item-side"><small>v' + escapeHTML(String(p.version || 1)) + '</small><span class="status-chip">' + escapeHTML(titleCase(p.status || "current")) + '</span></span></button>';
    }).join("") : '<div class="empty-inline">No decisions are recorded yet.</div>') + '</div></section><section class="panel"><div class="panel-header"><div><div class="panel-title">' + escapeHTML(active ? props(active).title : "Version history") + '</div><div class="panel-subtitle">Recorded reasoning and version history</div></div></div><div class="timeline">' + (timeline || '<div class="empty-state"><h3>Select a decision</h3><p>Its versions will appear here.</p></div>') + '</div></section></div>';
}

async function scanRadar() {
  const result = await api("/api/contradictions/scan", postOptions({}));
  app.radar = result.contradictions || [];
  await refreshState();
}

function contradictionRecord(item) {
  const p = props(item);
  const resolveRecord = (id, type, legacyId) => {
    const recordId = id || legacyId;
    if (!recordId) return null;
    const normalizedType = String(type || (legacyId ? "Decision" : "")).toLowerCase();
    const collections = normalizedType.includes("task")
      ? ["tasks"]
      : normalizedType.includes("decision")
        ? ["decisions"]
        : ["decisions", "tasks"];
    for (const collection of collections) {
      const found = (app.state[collection] || []).find((row) => row.id === recordId);
      if (found) return { id: found.id, type: collection === "tasks" ? "Task" : "Decision", properties: props(found) };
    }
    const fallbackType = normalizedType.includes("task") ? "Task" : normalizedType.includes("decision") || legacyId ? "Decision" : titleCase(type || "Record");
    return { id: recordId, type: fallbackType, properties: { title: "Record unavailable", value: recordId } };
  };
  const records = [
    resolveRecord(p.recordAId, p.recordAType, p.decisionA),
    resolveRecord(p.recordBId, p.recordBType, p.decisionB)
  ].filter(Boolean);
  return { id: item.id, properties: p, records };
}

function renderRadarPage() {
  const statusOrder = { open: 0, cleared: 1, resolved: 2 };
  const contradictions = (app.radar || app.state.contradictions || []).map(contradictionRecord).sort((a, b) => (statusOrder[a.properties.status] ?? 3) - (statusOrder[b.properties.status] ?? 3));
  const open = contradictions.filter((item) => item.properties.status === "open");
  return header("CONTRADICTION RADAR", "Find the mismatch before it spreads.", "Review conflicting decision positions and shared commitments with competing deadlines. Each candidate is inferred from graph records and needs a person to confirm it.", button("Scan again", "scan-radar", "secondary-button")) +
    '<div class="radar-alert"><span class="radar-alert-icon">!</span><div><strong>' + escapeHTML(String(open.length)) + ' open conflict' + (open.length === 1 ? "" : "s") + '</strong><p>These are rule-based candidates, not a claim that the team is definitely in disagreement. Review any attached source evidence before resolving.</p></div></div>' +
    '<div class="contradiction-list">' + (contradictions.length ? contradictions.map((item) => {
      const p = item.properties;
      const records = item.records;
      const recordMarkup = (record, index) => {
        if (!record) return '<div class="evidence-side"><span>POSITION ' + (index ? "B" : "A") + '</span><strong>Record unavailable</strong><small>Source details could not be loaded.</small></div>';
        const rp = record.properties || {};
        const main = record.type === "Task" ? (rp.title || "Untitled task") : (rp.value || rp.title || "Not available");
        const detail = record.type === "Task" ? [rp.owner || "Unassigned", rp.status ? titleCase(rp.status) : "", rp.dueAt ? "Due " + dateLabel(rp.dueAt) : ""].filter(Boolean).join(" · ") : (rp.proposedBy || rp.status ? [rp.proposedBy, rp.status ? titleCase(rp.status) : ""].filter(Boolean).join(" · ") : "Decision position");
        const evidence = index === 0 ? p.evidenceA : p.evidenceB;
        return '<div class="evidence-side"><span>POSITION ' + (index ? "B" : "A") + ' · ' + escapeHTML(record.type) + '</span><strong>' + escapeHTML(main) + '</strong><small>' + escapeHTML(detail) + '</small>' + (evidence ? '<blockquote>' + escapeHTML(evidence) + '</blockquote>' : '') + '</div>';
      };
      const status = p.status || "open";
      const cardState = status === "open" ? "open" : status === "cleared" ? "cleared" : "resolved";
      const footer = status === "open"
        ? '<div class="contradiction-footer"><span>Choose the record that reflects the team’s current position.</span>' + button("Resolve conflict", "resolve-conflict", "primary-small", ' data-id="' + escapeHTML(item.id) + '"') + '</div>'
        : status === "resolved"
          ? '<div class="contradiction-footer"><span>Resolved · ' + escapeHTML(dateLabel(p.resolvedAt)) + '</span><strong>' + escapeHTML(p.resolution || "Resolution recorded.") + '</strong></div>'
          : status === "cleared"
            ? '<div class="contradiction-footer"><span>This candidate no longer matches the current records, so it cannot be resolved.</span>' + (p.clearedAt ? '<small>Cleared · ' + escapeHTML(dateLabel(p.clearedAt)) + '</small>' : '') + '</div>'
            : '<div class="contradiction-footer"><span>This historical candidate is not active and cannot be resolved.</span></div>';
      return '<article class="panel contradiction-card ' + cardState + '"><div class="contradiction-head"><span class="certainty-chip inferred">INFERRED MATCH</span><span class="status-chip ' + escapeHTML(status) + '">' + escapeHTML(titleCase(status)) + '</span></div><div class="contradiction-head-main"><h2>' + escapeHTML(p.title || "Potential conflict") + '</h2><p>' + (p.topicKey ? 'Shared topic: <code>' + escapeHTML(p.topicKey) + '</code> · ' : '') + 'rule <code>' + escapeHTML(p.rule || "related records differ") + '</code></p></div><div class="contradiction-evidence">' + recordMarkup(records[0], 0) + recordMarkup(records[1], 1) + '</div>' + footer + '</article>';
    }).join("") : '<div class="empty-state"><div class="empty-state-icon">✓</div><h3>No conflicts found</h3><p>No current decision or shared commitment conflicts were detected in this workspace.</p></div>') + '</div>';
}

async function loadScenarios() {
  const result = await api("/api/scenarios");
  app.scenarios = result.scenarios || [];
}

function renderScenarioResult(result) {
  if (!result) return "";
  const baseline = result.baseline || {};
  const alternative = result.alternative || {};
  const baseImpact = baseline.impacts || [];
  const altImpact = alternative.impacts || [];
  const compare = (label, item, impacts) => '<section class="compare-card ' + label.toLowerCase() + '"><span class="compare-label">' + escapeHTML(label) + '</span><h3>' + escapeHTML(item.proposedValue || "Current value") + '</h3><div class="compare-number">' + escapeHTML(String(item.totalCount || 0)) + '<small>connected records</small></div><div class="simulator-results"><span><strong>' + escapeHTML(String(item.reworkCount || 0)) + '</strong> rework</span><span><strong>' + escapeHTML(String(item.hiddenCount || 0)) + '</strong> multi-hop</span></div><div class="compare-detail">' + impacts.slice(0, 5).map((impact) => '<div><i class="impact-hop ' + escapeHTML(impact.impactState) + '"></i><span>' + escapeHTML(impact.title) + '</span><small>' + escapeHTML(String(impact.hops)) + ' hops · ' + escapeHTML(impact.certainty) + '</small></div>').join("") + (impacts.length > 5 ? '<small>+' + (impacts.length - 5) + ' more connected records</small>' : "") + '</div></section>';
  return '<div class="scenario-banner"><strong>Isolated branch created</strong><span>This simulation is a separate decision node. The current decision history was not changed.</span></div><div class="two-col">' + compare("Baseline", baseline, baseImpact) + compare("Alternative", alternative, altImpact) + '</div><div class="panel scenario-delta"><span class="eyebrow">IMPACT DIFFERENCE</span><strong>' + escapeHTML(String(result.delta && result.delta.newlyAtRisk || 0)) + ' newly at-risk records</strong><span>Additional records marked for rework in the alternative branch.</span><small>Connected records change by ' + escapeHTML(String(result.delta && result.delta.totalChange || 0)) + '.</small></div>';
}

function renderSimulatorPage() {
  const first = (app.state.decisions || [])[0];
  if (!first) {
    return header("ALTERNATE REALITIES", "Explore a different call safely.", "Create an isolated branch after recording a decision to compare.", button("Add a decision", "create-decision", "primary-button")) +
      '<div class="panel empty-state authoring-empty"><strong>A starting decision is needed</strong><p>Once a decision is recorded, you can explore an alternative without changing the live project.</p></div>';
  }
  const resultMarkup = app.scenarioResult ? renderScenarioResult(app.scenarioResult) : app.scenarios.length ? '<section class="panel scenario-list"><div class="panel-header"><div><div class="panel-title">Saved simulations</div><div class="panel-subtitle">Stored branches from this workspace</div></div></div>' + app.scenarios.map((item) => '<div class="scenario-row"><span class="scenario-mark">↗</span><div><strong>' + escapeHTML(item.name) + '</strong><small>' + escapeHTML(item.candidateValue) + '</small></div><span class="compare-number">' + escapeHTML(String(item.alternativeCount)) + '<small>records</small></span></div>').join("") + '</section>' : '<div class="empty-inline">No saved branches yet. Create a private what-if to compare the current plan with an alternative.</div>';
  return header("ALTERNATE REALITIES", "Explore a different call safely.", "Create an isolated decision branch, then compare its actual downstream graph impact with the current value.", "") +
    '<div class="simulator-grid"><section class="panel"><div class="panel-header"><div><div class="panel-title">Create a what-if branch</div><div class="panel-subtitle">The base project stays unchanged.</div></div><span class="certainty-chip confirmed">ISOLATED</span></div><form class="form-panel" data-form="scenario"><label class="field-input"><span>Decision</span><select name="decisionId" class="form-control" required>' + decisionsForSelect(first && first.id) + '</select></label><label class="field-input"><span>Alternative value</span><input class="form-control" name="value" minlength="3" maxlength="240" required placeholder="What if we use passkeys?"></label><label class="field-input"><span>Branch name <small>(optional)</small></span><input class="form-control" name="name" maxlength="100" placeholder="Option B"></label><label class="field-input"><span>Reason to explore <small>(optional)</small></span><textarea class="field-area" name="reason" rows="3" maxlength="500" placeholder="What are we trying to learn?"></textarea></label><button type="submit" class="primary-button">Compare graph impact <span>→</span></button></form></section><div class="simulator-output">' + (app.scenarioResult ? renderScenarioResult(app.scenarioResult) : resultMarkup) + '</div></div>';
}

function bindGraphAsk() {
  const input = $("#overview-question");
  if (input && app.lastQuestion) input.value = app.lastQuestion;
}

function modal(title, content, footer) {
  $("#modal-root").innerHTML = '<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-label="' + escapeHTML(title) + '"><header class="modal-header"><div><div class="eyebrow">SAMEPAGE NEXUS</div><h2>' + escapeHTML(title) + '</h2></div><button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button></header><div class="modal-body">' + content + '</div>' + (footer ? '<footer class="modal-footer">' + footer + '</footer>' : "") + '</section></div>';
}

function closeModal() { $("#modal-root").innerHTML = ""; }

function focusModalField() {
  const field = $("#modal-root .modal input:not([type=hidden]), #modal-root .modal select, #modal-root .modal textarea");
  if (field) field.focus();
}

function openCreateDecision() {
  const content = '<form id="create-decision-form" class="form-grid" data-form="create-decision">' +
    '<label for="new-decision-title">Decision name<input id="new-decision-title" class="form-control" name="title" minlength="3" maxlength="120" required placeholder="Pilot sign-in method"></label>' +
    '<label for="new-decision-topic">Topic key<input id="new-decision-topic" class="form-control" name="topicKey" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxlength="80" required placeholder="sign-in-method"><small class="field-note">Use the same key for another position on this topic; the radar can then flag differing values.</small></label>' +
    '<label for="new-decision-value">Current decision<input id="new-decision-value" class="form-control" name="value" minlength="3" maxlength="240" required placeholder="Email magic link"></label>' +
    '<label for="new-decision-reason">Reason<textarea id="new-decision-reason" class="field-area" name="reason" rows="2" minlength="3" maxlength="500" required placeholder="Why is the team choosing this option?"></textarea></label>' +
    '<label for="new-decision-evidence">Supporting evidence<textarea id="new-decision-evidence" class="field-area" name="evidenceText" rows="3" minlength="3" maxlength="500" required placeholder="Paste a real quote, meeting note, or link description that supports this decision."></textarea><small class="field-note">Nexus stores exactly what you enter. This decision is recorded as a proposal with its rationale and evidence.</small></label>' +
    '<div class="modal-error" role="alert" hidden></div></form>';
  modal("Record a decision", content, button("Cancel", "close-modal", "secondary-button") + '<button type="submit" form="create-decision-form" class="primary-button">Save decision</button>');
  focusModalField();
}

function openCreateTask() {
  const decisions = app.state.decisions || [];
  if (!decisions.length) {
    modal("Add a task", '<div class="authoring-empty-copy"><strong>Record a decision first</strong><p>Every task needs a real relationship to the decision it depends on. Add that decision, then return to connect the task.</p></div>', button("Cancel", "close-modal", "secondary-button") + button("Add a decision", "create-decision", "primary-button"));
    return;
  }
  const ownerOptions = (app.state.people || []).map((person) => {
    const p = props(person);
    const selected = person.id === (app.state.identity && app.state.identity.personId) ? " selected" : "";
    return '<option value="' + escapeHTML(person.id) + '"' + selected + '>' + escapeHTML(p.name || "Workspace member") + (p.role ? " — " + escapeHTML(p.role) : "") + '</option>';
  }).join("");
  const content = '<form id="create-task-form" class="form-grid" data-form="create-task">' +
    '<label for="new-task-title">Task or commitment<input id="new-task-title" class="form-control" name="title" minlength="3" maxlength="140" required placeholder="Prepare mobile callback screen"></label>' +
    '<div class="inline-fields"><label for="new-task-due">Due date<input id="new-task-due" class="form-control" type="date" name="dueAt" required></label><label for="new-task-status">Status<select id="new-task-status" class="form-control" name="status" required><option value="planned">Planned</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option></select></label></div>' +
    '<label for="new-task-owner">Owner<select id="new-task-owner" class="form-control" name="ownerPersonId" required>' + ownerOptions + '</select><small class="field-note">Choose a person already in this workspace.</small></label>' +
    '<label for="new-task-decision">Depends on decision<select id="new-task-decision" class="form-control" name="dependsOnDecisionId" required>' + decisionsForSelect() + '</select><small class="field-note">Nexus records the direction Task → Decision, then traverses back from the decision to reveal downstream work.</small></label>' +
    '<label for="new-task-commitment">Shared commitment (optional)<input id="new-task-commitment" class="form-control" name="commitmentKey" maxlength="120" placeholder="Ship account recovery flow"><small class="field-note">Use the same phrase on related tasks to flag conflicting due dates. Leave blank to use this task title.</small></label>' +
    '<label for="new-task-evidence">Supporting evidence<textarea id="new-task-evidence" class="field-area" name="evidenceText" rows="3" minlength="3" maxlength="500" required placeholder="Paste the source note or commitment that links this task to the decision."></textarea><small class="field-note">This text is attached to the relationship as evidence.</small></label>' +
    '<div class="modal-error" role="alert" hidden></div></form>';
  modal("Add a connected task", content, button("Cancel", "close-modal", "secondary-button") + '<button type="submit" form="create-task-form" class="primary-button">Save task</button>');
  focusModalField();
}

function renderInspector() {
  const info = app.graphInfo;
  const nodeCount = app.map && app.map.nodes ? app.map.nodes.length : "—";
  const edgeCount = app.map && app.map.edges ? app.map.edges.length : "—";
  const query = app.lastQuery || "MATCH p=(root:Decision {id: $decisionId})<-[:DEPENDS_ON|ASSUMES*1..5]-(affected) RETURN p";
  $("#inspector").hidden = false;
  $("#inspector").innerHTML = '<div class="inspector-top"><div><span class="eyebrow">LOCAL GRAPH INSPECTOR</span><h2>Relate, in context</h2></div><button class="inspector-close" data-action="close-inspector" aria-label="Close inspector">×</button></div><div class="inspector-intro">This view reports records returned from the active workspace store. It does not execute a query from the browser.</div><div class="inspector-grid"><div class="inspector-stat"><strong>' + escapeHTML(String(nodeCount)) + '</strong><small>nodes loaded</small></div><div class="inspector-stat"><strong>' + escapeHTML(String(edgeCount)) + '</strong><small>relationships loaded</small></div></div><section class="inspector-section"><div class="inspector-label">STORE</div><div class="offline-panel"><strong>Relate ' + escapeHTML(info && info.relateVersion || app.state.relateVersion || "1.5.0") + '</strong><p>' + escapeHTML(info && info.path ? info.path : app.state.graph && app.state.graph.path || "Workspace store") + '</p><small>' + escapeHTML(info && info.bytes ? (info.bytes / 1024).toFixed(1) + " KB" : "Persistent local graph") + '</small></div></section><section class="inspector-section"><div class="inspector-label">LAST RETURNED CYPHER</div><pre class="code-block">' + escapeHTML(query) + '</pre><p class="subtle-note">The traversal starts at a Decision and follows DEPENDS_ON or ASSUMES in reverse, since dependent records point to their prerequisites.</p></section><section class="inspector-section"><div class="inspector-label">EVIDENCE CERTAINTY</div><div class="certainty-legend"><span class="legend-item"><i class="legend-swatch confirmed"></i>Confirmed relation with stored evidence</span><span class="legend-item"><i class="legend-swatch inferred"></i>Rule-based or assumed path that needs review</span></div></section><div class="inspector-foot">No cloud graph, external AI endpoint, or API key is configured.</div>';
  $("#app-shell").classList.add("inspector-expanded");
}

async function openInspector() {
  try {
    if (!app.map) await loadMap();
    app.graphInfo = await api("/api/graph/info");
    renderInspector();
  } catch (error) { toast(error.message, "error"); }
}

async function resolveConflict(id) {
  const item = (app.radar || app.state.contradictions || []).find((record) => record.id === id);
  if (!item || props(item).status !== "open") return;
  const p = props(item);
  const records = contradictionRecord(item).records;
  const options = records.map((record) => {
    const d = record.properties || {};
    const value = record.type === "Task"
      ? [d.title || "Untitled task", d.dueAt ? "Due " + dateLabel(d.dueAt) : "No due date"].join(" · ")
      : d.value || d.title || record.id;
    const detail = record.type === "Task"
      ? [d.owner || "Unassigned", d.status ? titleCase(d.status) : ""].filter(Boolean).join(" · ")
      : [d.proposedBy || "Position owner", d.status ? titleCase(d.status) : ""].filter(Boolean).join(" · ");
    return '<label class="resolve-option"><input type="radio" name="winningRecordId" value="' + escapeHTML(record.id) + '" required><span><strong>' + escapeHTML(value) + '</strong><small>' + escapeHTML(record.type + " · " + detail) + '</small></span></label>';
  }).join("");
  modal("Resolve this conflict", '<form id="resolve-form" data-form="resolve" data-id="' + escapeHTML(id) + '"><p class="modal-note">Choose the record that reflects the team’s current position. Your resolution and note will be saved to the graph.</p><div class="resolve-choice">' + (options || '<p class="empty-inline">The conflicting records are not available in this workspace.</p>') + '</div><label class="field-input"><span>Resolution note</span><textarea class="field-area" name="note" rows="3" maxlength="500" placeholder="Why did the team choose this?"></textarea></label><div class="modal-error" role="alert" hidden></div></form>', button("Cancel", "close-modal", "secondary-button") + '<button type="submit" form="resolve-form" class="primary-button"' + (options ? "" : " disabled") + '>Resolve conflict</button>');
}

function confirmDecisionChange() {
  const result = app.preview;
  if (!result) return;
  const decisionId = result.decision && result.decision.id;
  modal("Confirm decision change", '<form id="change-form" data-form="change-decision" data-decision-id="' + escapeHTML(decisionId) + '"><div class="modal-note">After you confirm, Nexus will create a new decision version, preserve the old one as superseded, and notify owners of the affected work.</div><label class="field-input"><span>New value</span><input class="form-control" name="value" minlength="3" maxlength="240" required value="' + escapeHTML(result.proposedValue) + '"></label><label class="field-input"><span>Reason / evidence</span><textarea class="field-area" name="reason" rows="3" maxlength="500" required placeholder="What changed, and what evidence supports it?"></textarea></label><div class="modal-error" hidden></div></form>', button("Cancel", "close-modal", "secondary-button") + '<button type="submit" form="change-form" class="primary-button">Save new version</button>');
}

async function handleClick(event) {
  const target = event.target.closest("button,[data-action],[data-view],.nexus-map-node");
  if (!target) return;
  if (target.dataset.view && !target.dataset.action) {
    event.preventDefault();
    openView(target.dataset.view);
    if (target.dataset.focus === "ask") window.setTimeout(() => $("#overview-question") && $("#overview-question").focus(), 80);
    return;
  }
  const action = target.dataset.action;
  if (!action) return;
  event.preventDefault();
  try {
    if (action === "navigate") {
      openView(target.dataset.view || "overview");
      if (target.dataset.focus === "ask") window.setTimeout(() => $("#overview-question") && $("#overview-question").focus(), 80);
    } else if (action === "create-decision") openCreateDecision();
    else if (action === "create-task") openCreateTask();
    else if (action === "inspector") await openInspector();
    else if (action === "close-inspector") {
      $("#inspector").hidden = true;
      $("#app-shell").classList.remove("inspector-expanded");
    } else if (action === "preview-ripple") await submitRipple();
    else if (action === "confirm-change") confirmDecisionChange();
    else if (action === "close-modal") closeModal();
    else if (action === "scan-radar") { await scanRadar(); renderPage(); toast("Contradiction scan complete."); }
    else if (action === "resolve-conflict") resolveConflict(target.dataset.id);
    else if (action === "ack-notification") {
      await api("/api/notifications/" + encodeURIComponent(target.dataset.id) + "/ack", postOptions({}));
      await refreshState(); renderPage(); toast("Acknowledgement recorded.");
    } else if (action === "load-history") {
      const result = await api("/api/decisions/history?id=" + encodeURIComponent(target.dataset.id));
      app.history = { items: result.history, current: (app.state.decisions || []).find((row) => row.id === target.dataset.id) || result.history.find((row) => props(row).current) };
      renderPage();
    } else if (action === "ask-suggestion") {
      await askGraphQuestion(target.dataset.question);
    } else if (action === "approve-decision") {
      const decisionId = target.dataset.id;
      if (!decisionId) throw new Error("Choose a decision proposal first.");
      await api("/api/decisions/" + encodeURIComponent(decisionId) + "/approve", postOptions({}));
      await refreshState();
      const result = await api("/api/decisions/history?id=" + encodeURIComponent(decisionId));
      app.history = { items: result.history, current: (app.state.decisions || []).find((row) => row.id === decisionId) || result.history.find((row) => props(row).current) };
      renderPage();
      toast("Decision approval recorded in the history.");
    } else if (action === "select-map-node") {
      app.selectedNodeId = target.dataset.id; renderPage();
    } else if (action === "open-search") openSearch();
    else if (action === "open-workspaces") openWorkspaces();
    else if (action === "open-account") openAccountMenu();
    else if (action === "create-invite") await createInvite();
    else if (action === "logout") {
      await api("/api/auth/logout", postOptions({})); app.state = null; showAuth(); toast("Signed out.");
    } else if (action === "change-person") await changeDemoPerson(target.dataset.personId);
    else if (action === "export-pack") window.location.assign("/api/graph/pack");
    else if (action === "import-pack") $("#graph-pack-file").click();
  } catch (error) {
    toast(error.message || "That action could not be completed.", "error");
  }
}

async function submitRipple() {
  const form = $('[data-form="ripple"]');
  if (!form) return;
  const decisionId = form.elements.decisionId.value;
  const value = form.elements.value.value.trim();
  app.preview = await api("/api/decision/ripple", postOptions({ decisionId, proposedValue: value }));
  app.lastQuery = app.preview.query;
  renderPage();
}

async function handleSubmit(event) {
  const form = event.target.closest("form");
  if (!form) return;
  const kind = form.dataset.form;
  if (form.id === "auth-form") {
    event.preventDefault();
    const body = { name: $("#auth-name").value, password: $("#auth-password").value };
    try {
      await api(app.authMode === "create" ? "/api/auth/register" : "/api/auth/login", postOptions(body));
      await openWorkspace();
    } catch (error) {
      $("#auth-error").textContent = error.message;
      $("#auth-error").hidden = false;
    }
    return;
  }
  if (!kind) return;
  event.preventDefault();
  const isAuthoring = kind === "create-decision" || kind === "create-task";
  let authoringSaved = false;
  if (isAuthoring) setFormBusy(form, true, kind === "create-task" ? "Saving task…" : "Saving decision…");
  try {
    if (kind === "ask") {
      const question = form.elements.question.value.trim();
      await askGraphQuestion(question);
    } else if (kind === "ripple") {
      app.preview = await api("/api/decision/ripple", postOptions({ decisionId: form.elements.decisionId.value, proposedValue: form.elements.value.value.trim() }));
      app.lastQuery = app.preview.query;
      renderPage();
    } else if (kind === "change-decision") {
      const result = await api("/api/decision/change", postOptions({ decisionId: form.dataset.decisionId, value: form.elements.value.value.trim(), reason: form.elements.reason.value.trim() }));
      closeModal();
      app.preview = result;
      app.lastQuery = result.query;
      await refreshState();
      renderPage();
      toast("New decision version saved. Affected owners were notified.");
    } else if (kind === "create-decision") {
      const body = {
        title: form.elements.title.value.trim(),
        topicKey: form.elements.topicKey.value.trim(),
        value: form.elements.value.value.trim(),
        reason: form.elements.reason.value.trim(),
        evidenceText: form.elements.evidenceText.value.trim()
      };
      await api("/api/decisions", postOptions(body));
      authoringSaved = true;
      closeModal();
      app.map = null;
      app.history = null;
      app.preview = null;
      await refreshState();
      renderPage();
      toast("Decision proposal saved with its rationale and evidence.");
    } else if (kind === "create-task") {
      const title = form.elements.title.value.trim();
      const commitmentKey = form.elements.commitmentKey.value.trim();
      const body = {
        title,
        dueAt: form.elements.dueAt.value,
        status: form.elements.status.value,
        ownerPersonId: form.elements.ownerPersonId.value,
        dependsOnDecisionId: form.elements.dependsOnDecisionId.value,
        commitmentKey: commitmentKey || title,
        evidenceText: form.elements.evidenceText.value.trim()
      };
      await api("/api/tasks", postOptions(body));
      authoringSaved = true;
      closeModal();
      app.map = null;
      app.selectedNodeId = null;
      app.preview = null;
      await refreshState();
      renderPage();
      toast("Task added with its owner, deadline, decision link, and evidence.");
    } else if (kind === "scenario") {
      const result = await api("/api/scenarios", postOptions({ decisionId: form.elements.decisionId.value, value: form.elements.value.value.trim(), name: form.elements.name.value.trim(), reason: form.elements.reason.value.trim() }));
      app.scenarioResult = result;
      await loadScenarios();
      renderPage();
      toast("Alternate branch compared against the current graph.");
    } else if (kind === "resolve") {
      const data = new FormData(form);
      const winningRecordId = data.get("winningRecordId");
      if (!winningRecordId) throw new Error("Choose the record that reflects the current position.");
      await api("/api/contradictions/" + encodeURIComponent(form.dataset.id) + "/resolve", postOptions({ winningRecordId, note: data.get("note") || "" }));
      closeModal();
      await scanRadar();
      renderPage();
      toast("Resolution saved. The involved people have a notification to acknowledge.");
    }
  } catch (error) {
    if (authoringSaved) {
      toast("Saved, but the workspace could not refresh. " + error.message, "error");
      return;
    }
    const target = $(".modal-error", form);
    if (target) {
      target.textContent = error.message;
      target.hidden = false;
    } else {
      toast(error.message, "error");
    }
    if (isAuthoring) setFormBusy(form, false);
  }
}

function openSearch() {
  const searchNodes = (app.state.decisions || []).concat(app.state.tasks || [], app.state.people || []);
  modal("Search this workspace", '<label class="field-input"><span>Search decisions, tasks, and people</span><input id="workspace-search" class="form-control" placeholder="Try “mobile build”"></label><div id="search-results" class="search-results"></div>', button("Close", "close-modal", "secondary-button"));
  const input = $("#workspace-search");
  input.focus();
  const update = () => {
    const query = input.value.trim().toLowerCase();
    const hits = query ? searchNodes.filter((node) => JSON.stringify(props(node)).toLowerCase().includes(query)).slice(0, 12) : [];
    $("#search-results").innerHTML = hits.map((node) => '<button class="search-hit" data-action="search-result" data-id="' + escapeHTML(node.id) + '"><small>' + escapeHTML(nodeLabel(node)) + '</small><strong>' + escapeHTML(nodeTitle(node)) + '</strong><span>' + escapeHTML(props(node).value || props(node).role || props(node).status || "") + '</span></button>').join("") || (query ? '<div class="empty-inline">No matching records in the loaded workspace data.</div>' : '<div class="empty-inline">Type to search the current workspace graph.</div>');
  };
  input.addEventListener("input", update);
  update();
}

function openWorkspaces() {
  const spaces = app.state.workspaces || [];
  modal("Your workspaces", spaces.map((workspace) => '<button class="search-hit" data-action="switch-workspace" data-id="' + escapeHTML(workspace.id) + '"><small>' + (workspace.demo ? "SAMPLE PROJECT" : "LOCAL WORKSPACE") + '</small><strong>' + escapeHTML(workspace.name) + '</strong><span>' + (workspace.id === app.state.identity.workspaceId ? "Current" : "Open workspace") + '</span></button>').join("") || '<div class="empty-inline">No other workspaces are available for this account.</div>', button("Close", "close-modal", "secondary-button"));
}

function openAccountMenu() {
  const demo = app.state.identity.demo;
  const rows = [
    '<button class="account-action" data-action="import-pack"><span>Import a graph pack</span><small>Private accounts only · .nexus-graph.json</small></button>',
    '<button class="account-action" data-action="logout"><span>Sign out</span><small>Your local graph remains on this device</small></button>'
  ];
  if (demo) rows.unshift('<div class="account-note">Sample identity switch</div>' + (app.state.people || []).map((person) => '<button class="account-action" data-action="change-person" data-person-id="' + escapeHTML(person.id) + '"><span>' + escapeHTML(props(person).name) + '</span><small>' + escapeHTML(props(person).role || "Teammate") + '</small></button>').join(""));
  modal("Account and data", rows.join("") + '<input id="graph-pack-file" type="file" accept="application/json,.json" hidden>', button("Done", "close-modal", "secondary-button"));
}

async function createInvite() {
  try {
    const result = await api("/api/workspace/invite", postOptions({}));
    modal("Invite a teammate", '<p class="modal-note">Share this single-use code with the person joining your local workspace. It expires ' + escapeHTML(dateLabel(result.expiresAt)) + '.</p><div class="invite-code">' + escapeHTML(result.code) + '</div><p class="subtle-note">This invitation is stored locally. Ask the teammate to create an account with this code from the same app instance.</p>', button("Copy code", "copy-invite", "primary-button") + button("Done", "close-modal", "secondary-button"));
    app.inviteCode = result.code;
  } catch (error) { toast(error.message, "error"); }
}

async function changeDemoPerson(personId) {
  await api("/api/demo/person", postOptions({ personId }));
  closeModal();
  await refreshState();
  renderPage();
  toast("Sample identity changed.");
}

async function switchWorkspace(workspaceId) {
  await api("/api/workspace/switch", postOptions({ workspaceId }));
  closeModal();
  await refreshState();
  app.map = null;
  renderPage();
}

async function importPack(file) {
  const parsed = JSON.parse(await file.text());
  const result = await api("/api/graph/pack/import", postOptions({ pack: parsed }));
  closeModal();
  await refreshState();
  app.map = null;
  openView("overview");
  toast(result.message || "Graph pack imported into a new local workspace.");
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action='switch-workspace']");
  if (target) {
    event.preventDefault();
    switchWorkspace(target.dataset.id).catch(showPageError);
    return;
  }
  const hit = event.target.closest("[data-action='search-result']");
  if (hit) {
    closeModal();
    openView("map");
    loadMap().then(() => { app.selectedNodeId = hit.dataset.id; renderPage(); }).catch(showPageError);
    return;
  }
  if (event.target.closest("[data-action='copy-invite']")) {
    navigator.clipboard.writeText(app.inviteCode || "").then(() => toast("Invite code copied.")).catch(() => toast("Copy the code manually.", "error"));
  }
});

document.addEventListener("click", (event) => {
  const backdrop = event.target.classList && event.target.classList.contains("modal-backdrop");
  if (backdrop) closeModal();
});
document.addEventListener("click", handleClick);
document.addEventListener("submit", handleSubmit);

document.addEventListener("change", (event) => {
  if (event.target && event.target.id === "graph-pack-file" && event.target.files[0]) {
    importPack(event.target.files[0]).catch((error) => toast(error.message, "error"));
  }
});

$("#auth-toggle").addEventListener("click", () => {
  app.authMode = app.authMode === "create" ? "login" : "create";
  $("#auth-error").hidden = true;
  syncAuthMode();
});
$("#open-demo").addEventListener("click", async () => {
  try {
    await api("/api/demo/start", postOptions({}));
    await openWorkspace();
  } catch (error) {
    showAuth("The sample workspace could not start. " + error.message);
  }
});
$("#mobile-menu").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
$("#workspace-switcher").addEventListener("click", openWorkspaces);
$("#invite-button").addEventListener("click", createInvite);
$("#open-inspector").addEventListener("click", openInspector);
$("#top-inspect").addEventListener("click", openInspector);
$("#export-pack").addEventListener("click", () => window.location.assign("/api/graph/pack"));
$("#top-search").addEventListener("click", openSearch);
$("#user-menu").addEventListener("click", openAccountMenu);
$("#top-avatar").addEventListener("click", openAccountMenu);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    $("#sidebar").classList.remove("open");
    $("#inspector").hidden = true;
    $("#app-shell").classList.remove("inspector-expanded");
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    openInspector();
  }
});

setIcons();
syncAuthMode();
openWorkspace();
