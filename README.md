# Sprintlane

A lightweight, mobile-first personal sprint and task organizer. It answers three questions on a phone: what am I working on, what comes next, and what have I finished?

It is a static site. Work saves automatically in your browser, with JSON export and import for backups and moving between devices. There is no server, account, external service or analytics. [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) describes the intended behaviour.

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
| `src/storage` | IndexedDB, automatic saving, startup and migration from the first release |
| `src/state` | Store: commits, undo, replacing the workspace, toasts |
| `src/ui` | React components and the board's touch handling (`drag.ts`) |

## Deploy to GitHub Pages

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. With *Deploy from a branch*, GitHub publishes the raw source and the site stays blank.
2. Push to `main`. `.github/workflows/pages.yml` runs all checks, builds with the repository's real path, and publishes only `dist/`. Pull requests run the checks without deploying.

The site appears at `https://<owner>.github.io/<repository>/`. To build for another path locally, set `BASE_PATH`, for example `BASE_PATH=/other/ npm run build`.

No secrets, variables or external services are needed. Deploying a new version keeps everyone's data, because it lives in their browser under the same address.

## Your data

**Saving is automatic.** Every change is stored in this browser's IndexedDB as you make it. There is no Save button. If saving ever fails, a warning appears with **Retry** and **Export JSON**, and your work stays open. **⋯ → Storage and data** shows when it last saved.

**Back up.** **⋯ → Export workspace** downloads everything, including archive and trash, as `sprintlane-backup-<date>.json`. Do this regularly and keep the file somewhere else.

**Restore, or move to another device.** Get the backup file onto the device, open Sprintlane there, then use **⋯ → Import workspace**. The file is checked completely before you are asked to replace the current workspace. Devices do not sync: the import is a copy, so continue on one of them.

**Limits of browser storage**

- It belongs to one browser on one device. Clearing site data, uninstalling the browser or using a private window loses it.
- Browsers can evict data when space is short. Sprintlane asks for protection after your first change, but the browser decides. The menu shows the answer as **Clean-up protection**. Safari may remove data from sites not visited for a while. On iPhone, a home-screen shortcut can have storage separate from Safari, so use one or the other.
- It is not encrypted. Other GitHub Pages sites of the same owner share the address `<owner>.github.io` and could technically read it. Avoid keeping passwords in tickets.
- With two tabs open, each picks up the other's changes. If both have unsaved changes, Sprintlane asks which to keep.

### Coming from the Google Drive release

Close other Sprintlane tabs, then open the new version in the **same browser**. Your workspace moves from `localStorage` to IndexedDB automatically, and the old copy is removed only after the new one has been read back. Drive files are not touched or read any more. If a Drive file is newer than this device, download it from Drive and use **Import workspace**; the format is unchanged.

After that you can delete the `VITE_GOOGLE_*` repository variables and the Google Cloud credentials if you created them.

### File format

One JSON file with `schemaVersion: 1`, `workspaceId`, `updatedAt`, `sprints`, `tickets` and `trash`. Types are in `src/domain/types.ts`, rules in `src/domain/validate.ts`. Invalid files are rejected with a reason and change nothing.

### Storage design

Database `sprintlane`, version 1, object store `workspaces`, key `primary`. The record holds the workspace, a save counter (`revision`), `savedAt` and whether the sample banner shows. One transaction checks the counter and writes the whole workspace, so a sprint closure is stored completely or not at all, and a tab cannot overwrite a save it has not seen. If the page closes while a save is unfinished, the pending workspace waits in the `localStorage` entry `sprintlane:unsaved` and is stored and removed at the next start. The theme also stays in `localStorage` because it is needed before the first paint. To change the database later, raise `DB_VERSION` and add a step to `upgrade` in `src/storage/indexeddb.ts`.

## Check on a real phone

Automated tests use Chromium's touch input and a short WebKit pass. Before relying on a release, check these on your phone:

1. Tap **+ Add ticket** and enter three titles. The keyboard stays up, the field stays visible, and the tab bar does not cover it.
2. Swipe across a card: the board moves one column. Swipe vertically: only that lane scrolls.
3. Hold a card until it lifts. Reorder it, drag it to the next lane, then hold it at the side edge to reach Completed. Put down a second finger to cancel.
4. In Planning, swipe a row left and right.
5. Add the site to the home screen, open it from there and reload.
6. Change a ticket, close the browser completely and reopen it. Then export a backup and import it again.
