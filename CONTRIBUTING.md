# Contributing

Bug reports and pull requests are welcome. Riff Journal is small on purpose: one person, one
guitar, thirty seconds a day. Changes that keep it that way are the easiest to accept.

## Reporting a bug

Use the **Bug report** form under Issues. Say which phone and Android version, which app version
(Settings → About), and what you did, what you expected, and what happened. Never paste your
journal's address or password into an issue.

## Making a change

1. Read [CLAUDE.md](CLAUDE.md): it describes the architecture, the data format and the design rules
   (one main action per screen, nothing on screen moves by itself, sentence case, no "·"-joined text).
2. For anything with more than two states, change the state machine in `app/src/state/` and its test
   first (see "State Machines" in CLAUDE.md).
3. Before opening a pull request:

   ```bash
   node tests/run.mjs
   cd app && npx tsc --noEmit -p .
   ```

   For screen changes, try the worst-case data too (debug builds show a "Data" switch; the web dev
   server has one at the bottom), and include a screenshot.
4. Keep `metadata.json` compatible: older app builds and existing journals must keep working.

## Ground rules

- Be kind and specific in issues and reviews.
- No telemetry, accounts or third-party services: each person's journal stays on their own
  bucket and Cloudflare site.
- Never commit keys, passwords or `.env` files. Signing keys live in `~/.config/riff-journal/`.
