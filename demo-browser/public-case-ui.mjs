import { PUBLIC_CASE } from "./public-case-input.mjs";
import { PUBLIC_CASE_TRACE, compareOutcomes, runPublicCase } from "./public-case.mjs";
import { RELEASE_OUTCOMES } from "./public-case-outcomes.mjs";

export function mountPublicCase(createDb) {
  const by = (x) => document.getElementById("public-" + x);
  const el = (tag, content, klass) => {
    const node = document.createElement(tag);
    if (content) node.textContent = content;
    if (klass) node.className = klass;
    return node;
  };
  const link = (title, url) => {
    const a = el("a", title + " ↗");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  };
  const intl = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
  const fmt = (date) => intl.format(new Date(date + "T00:00:00Z"));
  const status = (message, error = false) => {
    by("status").textContent = message;
    by("status").dataset.error = String(error);
  };

  let report;
  by("trace").disabled = false;
  by("trace").addEventListener("click", () => {
    let db;
    try {
      db = createDb();
      report = runPublicCase(db);
      const indirect = report.candidates.flatMap((c) => c.routes).filter((r) => r.leadsToBlock).length;
      by("sources").replaceChildren(el("p", PUBLIC_CASE.upstream.excerpt), link(PUBLIC_CASE.upstream.title, PUBLIC_CASE.upstream.url));
      by("results").replaceChildren(...report.candidates.map((p) => {
        const card = el("article", "", "item");
        const header = el("div", "", "item-header");
        const chip = el("span", p.state === "blocked" ? "Declared cap conflicts" : p.state === "review-dependency" ? "Check dependency" : "No known conflict", "badge");
        chip.dataset.state = p.state === "blocked" ? "rework" : p.state === "review-dependency" ? "review" : "connected";
        header.append(el("h3", p.name + " " + p.version), chip);
        card.append(header);
        for (const route of p.routes) {
          const details = el("details", "", "public-route");
          const caption = route.directBlock ? "Direct constraint" : route.leadsToBlock ? "Additional dependency path" : "Recorded path";
          details.append(el("summary", caption), el("p", [...route.packages].reverse().join(" → "), "path"));
          for (const item of route.evidence) {
            const entry = el("p", item.from + " depends on " + item.to + " · " + fmt(item.published) + ". " + item.excerpt + " ");
            entry.append(link(item.title, item.url));
            details.append(entry);
          }
          card.append(details);
        }
        return card;
      }));
      by("outcomes").replaceChildren();
      by("query").textContent = PUBLIC_CASE_TRACE;
      by("query-details").hidden = false;
      by("outcome-button").disabled = false;
      status(`${report.candidates.filter((p) => p.state === "blocked").length} pinned versions conflict. ${indirect} additional dependency paths would be missed by checking direct constraints alone.`);
    } catch (error) {
      status("Replay failed: " + error.message, true);
    } finally { db?.free(); }
  });

  by("outcome-button").addEventListener("click", () => {
    if (!report) return;
    const result = compareOutcomes(report, RELEASE_OUTCOMES);
    by("outcomes").replaceChildren(
      el("h3", "What maintainers later released"),
      el("p", `${result.matched} of ${result.documented} selected, documented releases appeared in the earlier review list. Each maintainer records NumPy 2 support in the release below. This is retrospective corroboration for these examples, not a measured accuracy rate, causal attribution, or an installed compatibility test.`, "hint"),
      ...result.results.map((release) => {
        const row = el("article", "", "item");
        row.append(el("h3", release.name + " " + release.version));
        const note = el("p", fmt(release.published) + " · " + release.description + " ");
        note.append(link("Read maintainer release notes", release.url));
        if (release.dateUrl) note.append(" · ", link("Release date on PyPI", release.dateUrl));
        row.append(note);
        return row;
      })
    );
    status(`Compared ${result.documented} later maintainer records with the earlier report.`);
    by("outcome-button").disabled = true;
  });
}
