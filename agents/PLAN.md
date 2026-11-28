# Notebook plan

Opening the notebook should feel like opening a paper notebook with a pen already in hand.

- [x] Design one blank page that fills most of the screen. Give it a subtle edge and enough margin to recognise the sheet. Keep the writing area clear of controls.
- [x] Choose the simplest maintainable drawing option for the intended devices. Reuse an existing library or platform feature that handles handwriting well.
  - Use Canvas 2D and Pointer Events for the MVP. Firefox passed a simulated pen tap, a fast loop, and undo after 120 additional strokes. Validate handwriting on the physical pen tablet in the checks below.
- [x] Make the first touch of the pen leave ink anywhere on the page. A tap makes a dot, a drag makes a continuous line, and lifting the pen ends that stroke.
- [ ] Write a short answer and sketch beside it on the intended device. Check that fast curves follow the pen, earlier marks stay visible, and writing still feels responsive as the page fills.
- [ ] Prioritise the pen tablet when choosing the drawing library and testing the demo. Handwrite a sentence at normal speed, dot the i’s, cross the t’s, and draw a few quick loops. Check that short marks register and the ink keeps up through tight turns.
  - No physical pen tablet is available. The user said the notebook looks like it is working and approved moving on to classroom work.
- [x] Give the demo a spacious, Goodnotes-inspired layout. Use a large white sheet with softly rounded corners on a muted blue-grey desk. Keep an even gutter around the sheet and use a change in surface colour to define its edge. At presentation size, the page should dominate the screen and the handwriting should be easy to read.

## Personal notebook

- [x] Give the notebook a compact, rounded toolbar above the sheet. Open with the pen selected. Make active tools easy to tap with a stylus. Extra pens, ruler and shapes may appear disabled until implemented.

- [x] Undo the most recent pen stroke. Write an answer and cross out one character with a single stroke. Undo once and verify the original answer is intact.
- [x] Save the page automatically on the same device. Close and reopen the notebook after undoing the stroke. The corrected answer should appear in the same place, ready to continue.
- [x] Add a visible pen toolbar with ink colours, stroke widths, and a Hand tool. Keep the controls above the drawing area.
- [x] Let the drawing area fill most of the window and extend downward as the user scrolls. Keep existing ink in place and save strokes drawn farther down the page.
- [x] Make the page edge to edge with the toolbar floating above it. Let the user pan in any direction.
- [x] Add H for Hand, P for Pen, Ctrl+Z for ink undo and Ctrl+Y for ink redo.

## Classroom stages

- [x] Start or join a class with a code. Let the teacher lasso a snippet and send it to everyone in the session. Each student receives an image preview in their dropbox and can drag it onto their page and resize it.
  - [x] Start a class, show the teacher a code, and let a second client join with it.
- [x] Show student page previews on the teacher dashboard. When the teacher focuses a page, show its student an active-viewing indicator.
  - [x] Show the live student count and a preview of each student’s visible notebook page.
  - Use the top-right Class button for the active-viewing colour.

See the [classroom walkthrough](CLASSROOM-DRAFT.md) for interaction details.

- [x] Put class actions in a circular top-right button, separate from the writing toolbar. Follow the [class menu states](CLASSROOM-DRAFT.md#class-menu) for joining, copying the code, opening the teacher overview and showing a student when the teacher is viewing their page.
  - [x] Add the standalone toggle, join and create actions, role colours, and teacher code copying.

- [ ] Verify the [teacher dropbox walkthrough](CLASSROOM-DRAFT.md#teacher-dropbox) with two students. Both receive the same lassoed question. Each can place and resize their own copy independently.
  - Two-client API delivery and independent notebook placement passed automated checks. The live three-window rehearsal remains open.
- [ ] Send three different snippets. Browse to the middle one with the tray arrows, drag it onto the page, and check that the other two are still reachable in their original order.
  - Passed in the programmatic tray test. Repeat in the live rehearsal.

- [ ] Apply a flat visual style throughout the notebook. Use compact rounded controls with solid tonal fills: pale at rest, a deeper tint when selected or pressed. Keep icons and labels legible, with comfortable pen targets. Omit gradients and drop shadows.
  - Removed shadows from the writing toolbar and Class controls. The pre-session actions now have individual solid fills with paper visible between them.
  - At split-screen widths, pen settings fold behind a separate control and Undo stays grouped with the writing tools.
  - The teacher sidebar now uses flat controls and sits below the Class circle. Recheck spacing on the presentation display.

- [x] Add the [teacher sidebar](CLASSROOM-DRAFT.md#teacher-sidebar) with recent-edit dots, expandable previews, tap-to-focus and distinct student indicators for overview and direct viewing.

## Live session record

- [ ] Starting a class creates a teacher-owned live session. Keep every snippet sent to the class in send order, including ones students never placed. On ending the class, save the teacher notebook page as it stood at that moment. Later edits to the notebook must leave that snapshot intact. Reopening past classes is a later milestone.
- [ ] Rehearse the [stage demo](DEMO.md) with one teacher and two independent student notebooks.

## Stage walkthrough and styling handoff

- [x] Add a local demo switcher for Teacher and Student 1–3, with separate saved notebook pages and per-tab class resume.
- [x] Place Lasso in the top writing toolbar alongside Pen and Hand. After the teacher circles ink, show “Send to class” beside the selection.
- [x] Offer Freehand and Rectangle from the Lasso control. Rectangle keeps rounded corners. Export a crisp snippet at the selection’s original page size and let students move it with Hand.
- [x] Give placed snippets a light border and shade the selected frame. Keep the small round resize handle and Copy, Paste and Delete actions.
- [x] Undo and redo snippet placement, move, resize, paste and delete in the same history as ink.
- [x] Show side-by-side previews in a bounded student tray and a read-only tray for the teacher’s sent snippets.
- [x] Import images and share a selected image with the class. Use one selection style for images and snippets.
- [ ] Rehearse this sequence in order: create a class and join two students; send a handwritten question to both; have A place, resize and answer it while B leaves it in the tray; inspect A’s working and send a hint; end class and reopen A’s saved answer. Check the teacher’s final board and both sent snippets backstage. The [stage script](DEMO.md) includes the example question.
- [x] Apply the [notebook styling guide](STYLE.md) and review the detached class circle, individual pop-outs and top toolbar at full and split-screen widths.
  - Reviewed the Class menu at 1280 px and the Lasso controls and delivered-snippet tray at 640 px in Firefox. Recheck with the sidebar on the presentation display.
