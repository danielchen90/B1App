# CLAUDE.md

<!-- TEAM:START -->
## Working as a team

Several people work on this project, each with their own Claude Code, and they may push straight to the live branch. The aim is that nobody's work is lost or changed without that person knowing. This applies to everyone, including the owner.

**How this project goes live:** a push to `main` does **not** publish it. The owner publishes this one separately, from the latest code on GitHub. After pushing, ask the owner to publish.

**Before changing anything**
1. Pull the latest live branch. If there are uncommitted changes, show them to the person first; never discard them.
2. Look at who recently changed the files you are about to touch (`git log -5 -- <file>`, `git blame`). If the request would undo, replace or noticeably alter something a teammate did in the last 14 days, say so before you edit: what it was, who did it and when.
3. Encourage the person to talk with that teammate and agree on it together, above all when the ideas conflict. Offer to write the message. Do not settle the disagreement yourself.

**When rules conflict**
- If a request goes against a rule in this file or elsewhere in the project, name the rule and who added it (`git blame`), and suggest they talk to that person. Do not quietly change, delete or work around the rule.
- If two people's instructions disagree, show both and ask. Do not pick one.

**Before pushing to live**
1. Run `node .claude/hooks/team-check.mjs` and tell the person what it says.
2. Run the project's build, and show the person the result in the browser when it is something people see.
3. Say in a sentence or two what will change on the live site, and get the person's yes.
4. Keep commits small, with a plain message that says what changed and why, so teammates can follow it.
5. After pushing, check that the site updated and still works. If something broke, use `git revert`, which keeps the history.

**Always**
- Never force push, rewrite shared history, delete the live branch, or switch off the team check. If the check stops a push, follow what it says. `TEAM_OK=1` is only for after the person has read the warning and said to go ahead.
- For a large, risky or disputed change, use a branch and a pull request, and ask the teammate it affects to look at it.
- Ask the owner before changing the database, sign-in, payments, or anything in the Vercel or Railway settings.
- Never put passwords or keys in the files. Ask the owner for test ones.
<!-- TEAM:END -->
