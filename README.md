# Sprintlane

A personal sprint board for your phone. It runs entirely in the browser: no account, no server.

[Check it out here](https://ashwin2rai.github.io/sprintlane/) 

If Sprintlane is useful to you, you can [buy me a coffee](https://buymeacoffee.com/ashwin2rai) ☕

## Run it

Requires Node 22.12 or newer.

```sh
npm ci
npm run dev      # http://localhost:5173/sprintlane/
```

To run all checks, including browser tests:

```sh
npx playwright install --with-deps chromium webkit   # once
npm run check
```

To publish, set **Settings → Pages → Source** to **GitHub Actions** and push to `main`.

## Use it

**Active Sprint**

- Tap **+ Add ticket**, type a title and press Enter. Keep typing to add more.
- Tap → to start a ticket, ✓ to complete it and ← to send it back.
- Hold a ticket, then drag to reorder it or move it to another column.
- Swipe sideways to see Completed. Tap a ticket to edit its details.

**Planning**

- Create sprints, then tap **Start** or **Close**. When closing, you choose where unfinished tickets go.
- Swipe a ticket left to move it, or right to send it to the active sprint.
- Closed sprints stay in Archive.

## Back up your work

Changes save automatically, but only in this browser on this device. Clearing browser data erases them, so back up regularly:

- **⋯ → Export workspace** downloads everything as a JSON file.
- **⋯ → Import workspace** restores that file, here or on another device. It replaces what is there.

Data is not encrypted, so keep passwords out of tickets.
