# Trips maintenance

Read DESIGN.md and README.md. Preserve the established light interface and optional itinerary stops. Code-only changes must work without the owner's PC or wiki.

## Cloud code changes during travel

- Code lives in this repository; canonical private trip data stays in WB. docs/data.enc.json is encrypted. Do not decrypt, replace or regenerate it for a code-only fix. Never request the trip passphrase for code edits or put it in a repository, issue, pull request or log.
- Install requirements-cloud.txt and Playwright Chrome. Run node --check docs/app.js, node --check docs/sw.js and python tools/test_trips.py. The synthetic suite needs no wiki files or secrets.
- Run python tools/stamp_cache.py for code-only edits, then python tools/stamp_cache.py --check. It updates the offline version without reading private data. Do not run tools/build.py in the cloud: it intentionally requires WB.
- Propose a branch/PR, state the change and checks, and keep it reversible. No deleting booking data, rotating passphrases, rewriting history or changing repository visibility. Do not send messages.
- GitHub read access does not establish write access. Verify a write-enabled connection restricted to this repository before claiming cloud edits are available. No account-wide token in a document or repository.
- Never enter any folder whose name contains NO_AGENT, NO AGENT, NO-AGENT or NOAGENT, including prefixes/suffixes and resolved paths. Native Windows file/folder searches use C:/Users/2simp/.claude/tools/safe_search.py; do not perform raw recursive walks.
- A phone icon update is complete only after checking the actual installed launcher name/icon and retained saved trip state. Manifest files alone are insufficient evidence. Use the connected S20 FE, not the S22.
