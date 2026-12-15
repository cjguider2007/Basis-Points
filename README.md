# Basis Points

A two-player macroeconomics game: one player runs the central bank, the other runs the Treasury of a fictional country.

- **Play online:** https://cjguider2007.github.io/Basis-Points/ (Google sign-in, invite a friend with a code)
- **One-screen version:** https://cjguider2007.github.io/Basis-Points/local.html (pass the device, or play solo against the AI)

## Layout
- `site/` is what gets published. Every push to `main` publishes it through GitHub Actions.
- `src/` holds the source: `engine.js` (economy), `politics.js` (voters, elections), `ui.js` (screens), `net.js` (online play), `template.html`.
- `firestore.rules` are the database security rules. Paste them into Firebase console > Firestore Database > Rules after any change.
- `tools/` holds the local test server and the two-player browser test.

## How online play works
Firebase Spark plan, no server code. Each browser runs the same deterministic engine from a shared seed. Sealed moves and secret goals are hidden by the security rules until both players have moved or the game has ended. A 5-minute clock fills in "no change" for a player who runs out of time.
