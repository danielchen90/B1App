// Team check: tells the person when their change touches lines a teammate changed recently.
// Claude Code runs it when a session starts and before every git push (.claude/settings.json).
// Run it yourself at any time:  node .claude/hooks/team-check.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const DAYS = 14;
const SKIP = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|.*\.tsbuildinfo)$/;
const mode = process.argv[2] || "check";
let input = {};
if (mode !== "check") { try { input = JSON.parse(readFileSync(0, "utf8")); } catch {} }
const command = input.tool_input?.command || "";
if (mode === "push" && !/\bgit\b[^;&|\n]*\spush\b/.test(command)) process.exit(0);

let cwd = input.cwd || process.cwd();
const strip = (s) => s.replace(/^["']|["']$/g, "").replace(/^~(?=\/)/, process.env.HOME || "~");
const moved = command.match(/(?:^|[;&]\s*)cd\s+("[^"]+"|'[^']+'|[^\s;&]+)/) ;
if (moved) cwd = path.resolve(cwd, strip(moved[1]));
const dashC = command.match(/\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/);
if (dashC) cwd = path.resolve(cwd, strip(dashC[1]));

const git = (...a) => execFileSync("git", ["-c", "core.quotepath=off", ...a], { cwd, encoding: "utf8", maxBuffer: 1 << 28, timeout: 25000, stdio: ["ignore", "pipe", "ignore"] });
const tryGit = (...a) => { try { return git(...a).trim(); } catch { return ""; } };
const out = (o) => { console.log(JSON.stringify({ hookSpecificOutput: o })); process.exit(0); };

try {
  cwd = git("rev-parse", "--show-toplevel").trim();
  const fetched = (() => { try { git("fetch", "--quiet", "origin"); return true; } catch { return false; } })();
  const live = tryGit("symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "") || (tryGit("rev-parse", "--verify", "origin/main") ? "main" : "master");
  const remote = `origin/${live}`;
  const base = git("merge-base", "HEAD", remote).trim();
  const me = [tryGit("config", "user.name"), tryGit("config", "user.email")].filter(Boolean).map((s) => s.toLowerCase());
  const mine = (name, mail) => me.includes(name.toLowerCase()) || me.includes(mail.toLowerCase());
  const day = (t) => new Date(t * 1000).toDateString();
  const log = (range, ...more) => tryGit("log", "--format=%h%x09%an%x09%ae%x09%at%x09%s", ...more, range).split("\n").filter(Boolean).map((l) => { const [id, name, mail, at, title] = l.split("\t"); return { id, name, mail, at: +at, title }; });
  const line = (c) => `- ${c.name}, ${day(c.at)}: "${c.title}" (${c.id})`;
  const newer = log(`HEAD..${remote}`);

  if (mode === "start") {
    const recent = log(remote, `--since=${DAYS} days ago`, "-n", "40").filter((c) => !mine(c.name, c.mail)).slice(0, 12);
    const text = [
      fetched ? "" : "Could not reach GitHub, so this may be out of date.",
      newer.length ? `This copy is ${newer.length} change(s) behind the live version. Pull before changing anything.` : "",
      recent.length ? `Changes teammates made in the last ${DAYS} days:\n${recent.map(line).join("\n")}\nIf the person asks for something that would undo or alter one of these, tell them before you change it.` : "",
    ].filter(Boolean).join("\n");
    if (text) out({ hookEventName: "SessionStart", additionalContext: `Team check\n${text}` });
    process.exit(0);
  }

  // Old lines this work changes or removes, by file.
  const target = mode === "check" ? [base] : [base, "HEAD"];
  const files = new Map();
  let file = null, header = false;
  for (const l of git("diff", "-U0", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/", ...target).split("\n")) {
    if (l.startsWith("diff --git ")) { file = null; header = true; }
    else if (header && l.startsWith("--- a/")) { file = l.slice(6).replace(/\t$/, ""); if (SKIP.test(file)) file = null; else files.set(file, []); }
    else if (l.startsWith("@@ ")) {
      header = false;
      const m = l.match(/^@@ -(\d+)(?:,(\d+))?/), n = m[2] === undefined ? 1 : +m[2];
      if (file && n) files.get(file).push([+m[1], +m[1] + n - 1]);
    }
  }
  const cutoff = Date.now() / 1000 - DAYS * 86400;
  const hits = [], near = [];
  for (const [f, ranges] of files) {
    const seen = new Map();
    if (ranges.length) {
      let c = null;
      for (const l of git("blame", "--porcelain", ...ranges.flatMap(([a, b]) => ["-L", `${a},${b}`]), base, "--", f).split("\n")) {
        const h = l.match(/^([0-9a-f]{40}) \d+ \d+/);
        if (h) { c = seen.get(h[1]) || { id: h[1].slice(0, 7), n: 0 }; c.n++; seen.set(h[1], c); }
        else if (l.startsWith("author ")) c.name = l.slice(7);
        else if (l.startsWith("author-mail ")) c.mail = l.slice(12).replace(/[<>]/g, "");
        else if (l.startsWith("author-time ")) c.at = +l.slice(12);
        else if (l.startsWith("summary ")) c.title = l.slice(8);
      }
    }
    const theirs = [...seen.values()].filter((c) => c.at > cutoff && !mine(c.name, c.mail));
    for (const c of theirs) hits.push(`- ${f}: ${c.n} line(s) from ${c.name}, ${day(c.at)}, "${c.title}" (${c.id})`);
    if (!theirs.length) for (const c of log(base, `--since=${DAYS} days ago`, "-n", "3", "--", f).filter((c) => !mine(c.name, c.mail)).slice(0, 1)) near.push(`- ${f}: ${c.name} also worked on this file, ${day(c.at)}`);
  }

  const who = [...new Set(hits.map((h) => h.match(/line\(s\) from (.*?), \w{3} \w{3} \d/)?.[1]).filter(Boolean))].join(" and ");
  const overlap = hits.length ? `This work changes or removes lines a teammate wrote in the last ${DAYS} days:\n${hits.slice(0, 25).join("\n")}${hits.length > 25 ? `\n- and ${hits.length - 25} more` : ""}` : "";

  if (mode === "check") {
    console.log([newer.length ? `The live version has ${newer.length} newer change(s). Pull first:\n${newer.slice(0, 12).map(line).join("\n")}` : "", overlap && `${overlap}\nTalk with ${who} before publishing.`, near.length ? `Same files, different lines (usually fine):\n${near.join("\n")}` : ""].filter(Boolean).join("\n\n") || "Nothing here overlaps with a teammate's recent work.");
    process.exit(0);
  }

  const onLive = tryGit("branch", "--show-current") === live || new RegExp(`push\\b[^;&|\\n]*\\b${live}\\b`).test(command);
  if (onLive && newer.length) out({ hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `Not pushed: the live version has ${newer.length} newer change(s).\n${newer.slice(0, 12).map(line).join("\n")}\nPull them in (git pull --rebase), keep both people's work, check the site again, then push. If the two changes conflict, show the person both versions and do not choose one for them.` });
  if (overlap && !/\bTEAM_OK=/.test(command)) out({ hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `Not pushed yet. ${overlap}\nTell the person, in plain words, what would change and whose work it is. Encourage them to talk with ${who} first and agree on it together, above all if the ideas or rules conflict; offer to write that message. Only after the person says to go ahead, push again with TEAM_OK=1 in front of the git command. Never add TEAM_OK=1 on your own.` });
  if (overlap) out({ hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: `${overlap}\nHave you talked with ${who}? Choose yes only if you want this to go out.` });
  process.exit(0);
} catch (e) {
  if (mode === "check") { console.error(`Team check could not run: ${e.message}`); process.exit(1); }
  if (mode === "push") out({ hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: "The team check could not run, so nobody has checked whether this touches a teammate's recent work. Push anyway?" });
  process.exit(0);
}
