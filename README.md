# Sprintlane

A lightweight, mobile-first personal sprint and task organizer. It answers three questions on a phone: what am I working on, what comes next, and what have I finished?

It is a static site. Work is kept in your browser, with JSON export and import and an optional manual save to one Google Drive file. There is no server, account or analytics. [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) describes the intended behaviour.

## Develop

Requires Node 22.12 or newer.

```sh
npm ci                                              # clean install from the lockfile
npm run dev                                         # http://localhost:5173/sprintlane/
npm run build && npm run preview                    # production build in dist/, then serve it
npm run lint && npm run typecheck && npm test       # fast checks
npx playwright install --with-deps chromium webkit  # once, for browser tests
npm run test:e2e                                    # browser tests against production builds
npm run check                                       # everything above
```

| Folder | Contents |
| --- | --- |
| `src/domain` | Workspace types, rules, search, checklist parsing and JSON validation. Pure functions |
| `src/data` | The sample workspace |
| `src/storage` | The recovery copy in `localStorage` |
| `src/state` | Store: commits, undo, persistence, toasts |
| `src/drive` | Save and conflict rules (`sync.ts`) and the Google client (`google.ts`) |
| `src/ui` | React components and the board's touch handling (`drag.ts`) |

`tests/e2e/drive.mocked.spec.ts` and `tests/unit/sync.test.ts` replace Google with a double. They do not prove that live Google access works; use the checklist below for that.

## Deploy to GitHub Pages

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. `.github/workflows/pages.yml` runs all checks, builds with the repository's real path, and publishes only `dist/`. Pull requests run the checks without deploying.

The site appears at `https://<owner>.github.io/<repository>/`. To build for another path locally, set `BASE_PATH`, for example `BASE_PATH=/other/ npm run build`.

## Enable Google Drive (optional)

Without this setup the app works fully on the device, and Save says that Drive is not set up.

In one [Google Cloud](https://console.cloud.google.com/) project:

1. **Enable APIs:** Google Drive API and Google Picker API.
2. **Consent screen** (Google Auth Platform): add the app name and contact email, and the single scope `https://www.googleapis.com/auth/drive.file`. While the app is in *Testing*, add your own account as a test user.
3. **OAuth client:** type *Web application*. Under **Authorized JavaScript origins** add `https://<owner>.github.io` (no path), `http://localhost` and `http://localhost:5173`, plus `http://localhost:4173` for previews. No redirect URI or client secret is needed.
4. **API key:** set *Application restrictions* to **Websites** with `https://<owner>.github.io/*`, `https://docs.google.com/*` (the Picker runs there) and `http://localhost:5173/*`. Set *API restrictions* to **Google Picker API**. Drive requests use the signed-in user's token, not this key.
5. **Variables:** add these under **Settings → Secrets and variables → Actions → Variables**, then rerun the workflow. Locally, copy `.env.example` to `.env.local`.

| Variable | Value |
| --- | --- |
| `VITE_GOOGLE_CLIENT_ID` | OAuth client ID |
| `VITE_GOOGLE_API_KEY` | Restricted API key |
| `VITE_GOOGLE_APP_ID` | Cloud project **number** |

All three are public identifiers that ship in the site's JavaScript, which is why the restrictions matter. Never add a client secret.

Sprintlane can only reach files it creates or you pick. New files are private to you. The access token stays in memory, so after reloading, tap **Reconnect** to reach Drive again.

## Your data

- **Local copy.** Every change is stored in this browser under this site's origin. Browsers can clear it, so export or save to Drive for anything that matters. Other GitHub Pages sites of the same owner share the origin and could technically read it.
- **Saving is manual.** The app compares the Drive file with the version it last saw and stops if it changed. This assumes one editor at a time. A change made in the instant between that check and the upload is not detected.
- **File format.** One JSON file with `schemaVersion: 1`, `workspaceId`, `updatedAt`, `sprints`, `tickets` and `trash`. Types are in `src/domain/types.ts`, rules in `src/domain/validate.ts`. Invalid files are rejected with a reason and change nothing.

## Check on a real phone

Automated tests use Chromium's touch input and a short WebKit pass. Before relying on a release, check these on your phone:

1. Tap **+ Add ticket** and enter three titles. The keyboard stays up, the field stays visible, and the tab bar does not cover it.
2. Swipe across a card: the board moves one column. Swipe vertically: only that lane scrolls.
3. Hold a card until it lifts. Reorder it, drag it to the next lane, then hold it at the side edge to reach Completed. Put down a second finger to cancel.
4. In Planning, swipe a row left and right.
5. Add the site to the home screen, open it from there and reload.
6. With Drive configured: create a file, change a ticket, **Save**, and confirm the file in Drive changed. Reload and **Reconnect**. Save from a second device, then edit and save on the first to see the conflict choices. Revoke access in your Google account and confirm that Save asks you to reconnect.
