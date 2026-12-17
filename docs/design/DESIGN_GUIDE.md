# Sprintlane · A clearer board at a glance

The visual anchor is the three descending bars already in `public/icon.svg`. Repeat them once beside the sprint name. Use a deep blue header to frame the work, pale lane surfaces to orient the eye, and individually raised tickets to show what can be picked up. The card title should be the first thing you read after the sprint name.

Open **Preview.html** in a browser. Switch between Active Sprint and Planning, alternate Light and Dark, and reveal the completed lane. The preview reconstructs representative markup with the supplied CSS, icons and fictional demo content. The first-run banner is dismissed. Controls within the phones are inert. On mobile the proposed version comes first. This is a design study, not a build of the React app.

## What changes and why

| Existing treatment | Direction | Place to start |
| --- | --- | --- |
| Similar gray outlines around lanes, tickets and groups | Remove competing outlines. Let the lane be the background and put the shadow on the movable object. | styles.css · .lane, .card, .section |
| Sprint name and utility buttons sit on the same gray canvas as the board | A compact cobalt band, small brand mark, white title, translucent circular Search and More. Keep the completion sentence. | Header.tsx, Board.tsx |
| Three small dots carry most status color | Carry a trace of the lane color down the column. Keep names, dots and counts readable independently of color. | Board.tsx · .lane-head |
| All card icons have similar emphasis | Blue circle advances, mint circle finishes, plain muted arrow returns. Keep the two In Progress controls at opposite corners. | Board.tsx · QUICK |
| Tiny page dots and color-only tab selection | Two short rails, longer at the current stop. Underlay the active tab icon with a tinted capsule and keep both text labels. | Board.tsx, App.tsx |
| Planning panels compete equally | Highlight the active section with a slim blue edge and Active label. Use one surface per group and quiet row dividers. | Planning.tsx |

## Palette and typography

Use the supplied CSS variables throughout, including overlays. Names below match the code. The dark palette uses blue-gray surfaces so cards remain distinct even with very little shadow.

| Role | Light | Dark |
| --- | --- | --- |
| Page / surface | #EDF2F9 / #FFFFFF | #0C1322 / #202D43 |
| Primary / secondary text | #152441 / #53637B | #F3F7FF / #B1C1DA |
| Header gradient | #153484 → #285DE2 | #172C5A → #224797 |
| To Do / In Progress / Completed wells | #E0E9F6 / #F6ECDB / #DDEDE8 | #131F34 / #262329 / #102D2B |
| Action / finish | #174DC7 / #087457 | #A8C6FF / #75E3BA |

Retain system fonts. Use a 24–30 px bold, tightly spaced sprint title, 17 px group headings, 15 px semibold lane labels, 15 px medium ticket titles at 1.32 line height and 13 px tabular counts. Keep inputs at 16 px or larger. Prefer rem units with system text scaling. Allow wrapping. A short task should stay compact, while a long task gets as much height as it needs.

Use the existing 12 px board gutter, 8 px card gap and narrower small-phone rules. Lane corners are 18 px, cards 13 px, sheets 22 px. Use circular shapes for quick actions and keep labels as text. Avoid decorative badges, gradients on tickets, stock illustrations, extra hero space and always-visible drag handles.

## The small moments

- **Progress.** Use the bottom edge of the header as a 5 px track. The mint/green fill follows the existing ratio. Retain the plain-language count and progress semantics, including zero tickets. On screens without a board, omit the track.
- **Capture.** Keep + Add ticket quiet, aligned to the first line of the tickets. On tap, replace it in place with a focused field. Enter leaves the keyboard ready for the next title. Keep the add action reachable when the lane is empty.
- **Move.** Retain the existing 46 × 44 px hit boxes around the smaller glyphs. On press, briefly compress just the glyph. Use the existing arrival animation and Undo toast. Never move the board automatically after a quick action. Keep the drag ghost, lifted placeholder and target outline visible in every theme.
- **Checklist.** Keep the fraction away from both quick actions. On narrow cards or with large counts, put it on its own line directly below the title. Test 12/100 and enlarged text. A count must never block a tap.
- **Planning.** Show status only where it helps planning. Keep Close, Start, overflow and expand controls distinct. Preserve opaque swipe-row backgrounds so hidden actions stay hidden. Give Archive and Backlog the same restrained treatment as other collapsed groups.
- **Details.** In TicketSheet.tsx let .title-field lead, keep .facts neutral and reserve accent fill for the selected status. Give Markdown comfortable spacing, a clearly visible Edit control and green checked boxes. Preserve the handling of historical tickets. Never open this sheet during creation.
- **System surfaces.** Use the same type and palette for Search, MenuSheets and SprintSheets. Keep destructive confirmations red. Make the sample notice dismissible and storage failure alerts prominent even on the blue header. Keep Retry, Export and cross-tab recovery actions visible. No cloud or Save controls.
- **Motion.** Aim for 120 ms press feedback and 180–240 ms transitions. Keep transforms off the draggable root. Honor the existing reduced-motion and keyboard rules.

## Integration details

The supplied stylesheet is a starting point. Load it after src/ui/styles.css for review. During integration merge tokens into the original theme declarations so the same values apply to system and explicit modes. Keep the initial paint consistent in index.html and src/ui/theme.ts. Check public/app.webmanifest. Preserve the existing icon. Replace the CSS approximation of its bars with a small decorative inline SVG if needed.

The app keeps hidden tabs mounted to retain scroll positions. Preserve that behavior, VisualViewport sizing, safe-area padding, data attributes used by drag.ts and the 720 px breakpoint. Keep the board’s scroll math and the existing horizontal snap behavior. The two-column view must show two whole lanes at 390 px, with the third fully accessible. Check 320 px and large text for squeezed counts. Keep three columns on wider screens.

## Review before merging

Compare the same seeded data before and after at 320, 390, 430 and 768 px. Capture both board positions, expanded Planning, ticket details, search, sample banner and a storage warning in both themes. Verify contrast, focus rings, increased type, keyboard clearance and reduced motion. Exercise the real app with a touch pointer, including long press, edge scroll, cancelled drag, both In Progress actions, swipe to move, title entry twice and Undo. Verify that reloading preserves order. The static preview alone cannot establish these behaviors.
