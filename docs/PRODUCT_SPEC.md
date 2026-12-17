# Sprintlane · Product specification

**Version 1.0 • Personal sprint organizer • Suggested repository `sprintlane`**

Sprintlane answers three questions on a phone. What am I working on? What comes next? What have I finished? A single person manages a single workspace. They can capture a task during a meeting, advance it with one tap, and choose what carries into the next sprint.

## 1. The essential experience

Open directly into **Active Sprint**. The only other bottom tab is **Planning**. Keep global search and the Drive save action within reach on both tabs. A compact overflow menu holds appearance, workspace files, Drive connection, trash and demo controls. Keep the bottom navigation clear of the phone's home indicator and the on-screen keyboard.

| Intent | Shortest path |
| --- | --- |
| Capture a task | Tap + Add ticket, type a title, press Enter |
| Add context | Tap the created card, edit its details |
| Start a task | Tap the arrow on a To Do card |
| Finish a task | Tap the checkmark on an In Progress card |
| Change priority | Hold and drag vertically |
| Plan later work | In Planning, swipe a row and select a destination |
| Preserve work in Drive | Tap Save |

**Scope boundary.** Ship a mobile website on GitHub Pages. A home-screen shortcut is sufficient. Keep local JSON and Google Drive available without an application server. Exclude CSV, tags, multiple workspaces, accounts for the app itself, collaboration, deadlines, story points, priority fields, recurring tasks, custom workflows, automatic sprint transitions, background sync, advanced offline support and native packaging.

## 2. First launch

Immediately show an editable example board in the chosen system theme. No sign-in, setup wizard or blocking welcome screen. A small banner says “You're exploring a sample workspace” with **Start fresh**, **Load workspace** and **Dismiss**. Load offers local JSON or Drive. Dismiss keeps the work and hides the banner across visits.

| Location | Initial tickets |
| --- | --- |
| Sprint 01 · To Do | Prepare weekly presentation, Update documentation, Review budget proposal, Organize project files |
| Sprint 01 · In Progress | Review project requirements, Investigate performance issue |
| Sprint 01 · Completed | Set up development environment, Schedule kickoff meeting |
| Sprint 02 · Planned | Prepare project roadmap, Review stakeholder feedback, Explore automation opportunities |
| Backlog | Research new productivity tools, Organize reference materials, Review long-term objectives |

Show **2 of 8 completed**. Include meaningful Markdown in several tickets. Give “Review project requirements” a four-item checklist with two items checked.

Seed once per new browser workspace. Start fresh creates a deliberately empty workspace after confirmation. Offer Reset demo behind confirmation in settings. Preserve a way to export before replacing data. Neither action writes to Drive or retains an old file as its save target. Never seed on an empty ticket count, a read error or a failed Drive request. With no active sprint, show **Go to Planning**.

## 3. Capture first, edit later

This interaction is identical wherever creation is available. Place **+ Add ticket** after the last To Do card and at the end of each expanded open list in Planning, including the backlog. Keep it visible in empty lists.

1. Tapping + focuses one inline, single-line title input and brings up the phone keyboard. Scroll it into view.
2. Enter or the keyboard's Done action trims the text and immediately creates exactly one ticket at the end of that list. Ignore blank input and Enter used to compose text.
3. Set status to To Do and description to empty. Persist locally. Clear the input and retain focus for consecutive entries.
4. Only an explicit tap on the ticket opens details. Never open a form, ask for more fields or show a confirmation on creation.

Tapping away from an empty field dismisses it. For a nonempty draft, preserve the text on blur until submitted or cancelled. Never create on blur.

### Details

Open a bottom sheet that can expand to full height. Show editable title, status, sprint or backlog, and description. Hide Delete in overflow. Keep a nonempty title. Save valid edits locally on dismissal. Respect the movement rules below.

Default to rendered Markdown. An edit icon switches to plain text with a Done action. Support headings, emphasis, lists, task lists, links and code blocks. Toggling a checkbox in preview updates the corresponding Markdown line and the card's count. Ignore checkbox-like text in code. Finishing a checklist leaves the ticket's status unchanged. Treat imported content as untrusted and render safely.

## 4. Active Sprint

Use the sprint name, completed count and slim progress bar above **three parallel columns** in order To Do, In Progress, Completed. Count all live tickets in the active sprint. For an empty sprint show 0 of 0 and an empty bar.

On a portrait phone show **two full columns**. Snap horizontally by one column between To Do + In Progress and In Progress + Completed. Keep In Progress visible at both stops. Use a subtle horizontal position indicator. Each lane scrolls vertically on its own with a pinned name, colored marker and count. Preserve scroll position when returning from details or Planning.

Cards show a wrapping title, optional checklist fraction and a thumb-friendly action. Keep short cards compact enough for roughly five to seven per lane on a typical phone. Allow extra height for longer text and larger fonts. Omit IDs, dates and descriptions.

| Gesture | Effect |
| --- | --- |
| Tap card body | Open details |
| Tap arrow in To Do | Move to In Progress |
| Tap checkmark in In Progress | Move to Completed |
| Tap left arrow in In Progress | Move back to the end of To Do |
| Tap return arrow in Completed | Move back to In Progress within this active sprint |
| Ordinary horizontal swipe, even over a card | Scroll board without changing status |
| Ordinary vertical swipe | Scroll the touched lane |
| Hold then drag up or down | Reorder To Do or In Progress |
| Hold then drag across lanes | Change status and choose position in one continuous movement |

Once picked up, lift the card, show the drop gap, highlight the destination and scroll near edges. Cancelling preserves the original order. Make the quick action a separate hit target. It must never open details or shift the board to another horizontal position. Animate the move briefly and offer **Undo**. Provide tap alternatives for moving and reordering through ticket actions.

Position alone defines priority. New and quick-moved items append to open lanes. A precise drop chooses the insertion point. Completed is newest completion first, with no manual reordering. Closing or leaving a sprint ends its active priority ordering.

## 5. Planning and sprint history

Show collapsible lists in order of active sprint, planned sprints, permanent backlog, New sprint and Archive. Keep names, counts and relevant sprint actions visible. Expanded rows show titles only. No drag handles, priority controls, swimlanes, descriptions or checklist counters. Order rows by addition to that list, independent of active board rank.

Swipe a row left to reveal **Move** with a sprint or backlog selector. Swipe right to send it to the active sprint when available and different. Also offer Move by tap. Exclude closed sprints and the current destination. Preserve the ticket ID, description and checklist. Moving to backlog resets to To Do. Moving unfinished work between open sprints preserves its status. Return completed work to an open status before transferring it.

### Sprint controls

- **Create or edit** a named sprint with optional start and end dates. If both exist, the end cannot precede the start. Dates are informational.
- **Start** is available only in Planning on a planned sprint when none is active. There may be zero or one active sprint. Starting uses existing list order within each lane.
- **Close** shows the completed and unfinished counts. If unfinished tickets remain, require a fresh selection every time from a single selector listing Backlog and all planned sprints. No preselection. Apply that choice to all unfinished tickets. With none unfinished, omit the selector. Cancel changes nothing.
- **Confirm closure** archives completed tickets with their sprint, transfers unfinished ones in relative order after existing destination tickets, and records the closing totals together. Preserve In Progress in a planned sprint. Reset backlog transfers to To Do. Leave the app without an active sprint. Never offer automatic activation.
- **Delete planned sprint** only when empty. Direct the user to move remaining tickets first.

Archived sprints remain searchable. Allow editing historical ticket titles, descriptions and checklists. **Reopen ticket** moves the same ticket to Backlog as To Do, preserving checklist contents. The sprint remains closed. Show the original completion fraction and rollover count separately from today's remaining archive contents. Reopening, editing or deleting a ticket cannot rewrite the closing figures.

## 6. Search and recovery

Global search matches title, Markdown text, ticket identifier and sprint name across active, planned, backlog and archived work. Group matches by location. Open the original ticket and preserve the query on return. Search never changes priority. Keep deleted items in Trash only.

Offer immediate Undo for moves, reorders, edits, deletions and sprint transitions. Undoing closure restores the sprint and all transferred tickets together. Limit Undo to the most recent compatible change. Do not undo across workspace replacements. Trash persists until restored or explicitly purged. Restore to the prior location when valid, otherwise to Backlog as To Do. Confirm permanent deletion.

## 7. Visual language

Follow the phone's appearance by default. Offer System, Light and Dark. Use native system fonts, large sprint titles, quiet surfaces, rounded cards, subtle separation and a fixed two-tab bar. Use blue for actions, amber for work underway and green for completion. Pair color with readable text or icons.

| Role | Light | Dark |
| --- | --- | --- |
| Page | #F5F5F7 | #121214 |
| Surface | #FFFFFF | #222225 |
| Main text | #171719 | #F5F5F7 |
| Action | #2563EB | #91A7FF |

Use generous touch areas around small icons, accessible names, visible focus and reduced-motion support. Keep the Save state legible in both themes. Avoid full-page horizontal overflow.

**Visual references in the handoff bundle.** Use [Active Sprint](reference/active.png) for parallel lanes and [Planning](reference/planning.png) for the rightmost phone only. The stacked boards in the Planning image are obsolete. Written behavior takes precedence. Retain both bottom tabs, use the status-specific icons above, remove Planning checkboxes and handles, and use two scroll stops. The example names and counts in the artwork are illustrative.

## 8. One portable workspace

One versioned JSON file holds the workspace. Local export always includes the latest local state, even with unsaved Drive changes. Import validates before replacement, offers export of current work, and requires confirmation. Invalid files leave current data intact. Reject unknown schema versions, duplicate IDs, blank titles, dangling sprint references and multiple active sprints with a useful explanation.

### Recommended file contract

| Entity | Contents |
| --- | --- |
| Workspace | schemaVersion, workspaceId, updatedAt, sprints, tickets, trash |
| Sprint | id, name, state (planned, active, closed), optional planned dates, actual start and close times, closing summary |
| Closing summary | completed, total and rolledOver at closure |
| Ticket | id, title, description in Markdown, sprintId (null for backlog), status, order within open lane, list addition order, createdAt, updatedAt, completedAt |
| Trash entry | Original ticket and deletion time |

Use stable unique IDs, calendar dates for optional schedules and UTC timestamps for events. Clear current completion time on reopening. Derive checklists from Markdown. Keep credentials, Drive binding, local save state, appearance and onboarding preferences outside the file. Preserve every user-visible record and ordering through export and reimport.

### Local recovery and Google Drive

Persist every committed change locally. Clearly distinguish **On this device** from **Saved to Drive**. If local storage fails, warn immediately and offer JSON export. Browser storage is a recovery copy and may be cleared.

1. **Connect.** Authorize Google Drive on demand. Offer creating a new private JSON file from current work or selecting an existing file to load. Confirm the action and filename. Selecting an existing file loads it after validation and confirmation. It never uploads the demo over that file.
2. **Return.** Restore local work immediately. When a connected file is accessible, refresh from it only if there are no pending local changes and it is newer. Retain local work when authorization or connectivity is unavailable.
3. **Save.** A deliberate tap writes a snapshot to the connected file. Show Save, Saving, Saved, Retry or Reconnect as appropriate. An edit made during upload remains pending. In unconnected mode Save offers connection or local export.
4. **Detect conflicts.** Check the connected file's version against the last loaded or saved version before writing. If changed, pause and offer to export local work, reload Drive after confirmation or save a separate copy. Do not silently replace either version. No merging or background writes. This simple check assumes one editor and does not guarantee concurrent editing.
5. **Recover.** On failure keep local changes pending and exportable. Reconnect or retry explicitly. Never silently recreate a missing file. Local import, reset or starting fresh disconnects the previous save target. Confirm before replacing unsaved content.

## 9. Release checks

Verify in a portrait phone viewport in both themes. Run touch and keyboard checks on a real phone when available.

- **Cold start.** The example board appears immediately. After Start fresh and refresh, the empty workspace stays empty.
- **Capture.** Enter three titles consecutively in To Do, then one in a planned sprint and one in backlog. Check destinations, order and focus. Blank Enter creates nothing. No details sheet appears until a ticket is tapped.
- **Board.** Swipe across a ticket without moving it. Reorder vertically, drag across lanes and cancel a drag. Advance twice with one tap each, then Undo. Check position, counts and progress after reload.
- **Planning.** Try to start a second sprint. Cancel closure, then close the original example with Sprint 02 selected. Expect 2 archived, 6 transferred, 9 in Sprint 02 and zero active. Start Sprint 02 manually. Repeat with Backlog and with no unfinished tickets.
- **History.** Edit an archived checklist from search. Reopen its ticket into Backlog. Verify the original 2 of 8 summary remains. Delete, restore and check identity.
- **Files.** Round-trip JSON with archive, trash, ordering and checklists. Reject malformed input without replacement. Simulate a failed save, expired access, changed remote file and edits during upload. Verify export remains available.
- **Hosting.** Load from the repository subpath on GitHub Pages, refresh and reopen via phone shortcut. Confirm the application remains usable without Google configuration and no private workspace ships in the site.
