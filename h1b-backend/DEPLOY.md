# H-1B sync backend

Syncs the `/h1b/` page's to-do ticks and practice ratings between devices. The
page encrypts everything with a key derived from the vault passphrase before
sending it, so this Apps Script project stores only ciphertext. Requests are
gated by a sync id (also derived from the passphrase); only its SHA-256 is kept.

## Deploy

```bash
cd h1b-backend
npm install
npx clasp login            # skip if already logged in
npx clasp create --type standalone --title "H-1B Sync" --rootDir src
npx clasp push
npx clasp deploy --description "h1b sync"
```

`appsscript.json` makes it a web app that runs as you and accepts anonymous
calls. Copy the deployment's URL
(`https://script.google.com/macros/s/<deploymentId>/exec`) into `SYNC_URL` in
`h1b/app.js`, bump the `?v=` numbers in `h1b/index.html`, and push the site.

## Pair the passphrase

1. `npx clasp open-script`, select `openH1bPairing`, and run it (approve the
   permission prompt the first time).
2. Unlock `/h1b/` on any device. That unlock claims the store and closes
   pairing; the header should show "Synced".

Other devices unlocked with the same passphrase then sync automatically.

## After changing the vault passphrase

Run `resetH1bSync` in the editor, then repeat "Pair the passphrase". Ticks
still saved on a device are uploaded again on its next unlock.

## Updating the code

`npx clasp push`, then `npx clasp deploy --deploymentId <id>` so the existing
`/exec` URL serves the new version.

## Tests

```bash
npm test
```
