# Classroom walkthrough for discussion

The personal notebook comes first. These are proposed follow-on tasks.

- [x] Start a class session from the same notebook used for personal writing. Show a class code the teacher can give students.
- [x] Let a student choose “Join class” and enter the code.
- [x] Share the student’s current notebook page. Show a muted grey drop area with a dashed border while the class is live.
- [x] Let the teacher write on their board, lasso a snippet and tap “Send to class” beside the selection. Offer the same action on right-click. Deliver an image preview to every joined student’s drop area.
- [x] Let the student drag the image onto their page, select it and resize it. Check that dropping a snippet leaves existing handwriting in place.
- [x] Use the [teacher sidebar](#teacher-sidebar) for the overview and individual page views.

## Class menu

- [x] Anchor a circular class button at the top right of the screen as the page pans. Use a simple group icon. Tapping it reveals a short stack of rounded rectangular options directly beneath it. Tapping it again collapses the stack. Opening the menu keeps the current pen and page position.
- [x] Before a session, show “Join class” and “Create class”. Join opens the code entry field. Create opens the teacher’s session menu.
- [x] For the teacher, show the session code with a “Copy code” button. Copy just the code and briefly show “Copied” when it succeeds. Show a single “Students (3)” option using the live joined count. Selecting it opens the planned dashboard of student previews.
- [x] Show the teacher’s viewing state in the student’s class button as described below.

- [x] Refine the class toggle from the demo screenshot. Keep the trigger a flat circle. Show “Join class” and “Create class” as individual, label-width rounded rectangles aligned beneath its right edge. Leave visible workspace between the buttons. Omit the enclosing menu card, shared background, border and shadow.

## Teacher dropbox

- [x] On joining, show a compact rounded tray labelled “From your teacher”. Use a pale blue-grey fill, a fine dashed outline and the same corner radius as the notebook controls. Suggested position for the demo is the lower-left workspace edge, fixed while the page pans.
- [x] When a snippet arrives, show the teacher’s handwriting as a white thumbnail inside the tray. Keep the writing area and current stroke undisturbed. If several snippets arrive, keep each available until placed.
- [x] Drag a thumbnail onto the page with the pen. At release, place the image at the drop point and show a corner resize handle. Remove the placed thumbnail from the tray. A cancelled drag leaves the thumbnail available.
- [ ] End the class and hide the tray. Images already placed stay on the student’s page alongside their handwriting.
- [x] Show pending thumbnails side by side, in arrival order. Limit thumbnail heights and let the tray scroll horizontally at its width limit. Keep the previous and next controls and position count. Drag any thumbnail to place it and remove it from the student tray. Undo returns it in order and redo removes it again.
- [x] Show the teacher a separate read-only “Sent to class” tray at the lower left with the sent snippets in order.

## Teacher sidebar

- [x] Teacher sees one activity dot per student. Green means input on the notebook canvas in the past 7 seconds. Orange means 7 seconds or more since the last input, or no input yet. Count pen, touch and mouse movement over the canvas, drawing and moving a snippet. Ignore background preview refreshes, incoming snippets and movement over menus. Keep updating during a long stroke. The label is “Active” or “Inactive for 7s”.
- [x] In the expanded sidebar, hovering a student tile highlights it immediately and reports direct viewing for that student. Moving to another tile transfers the highlight. Leaving the tiles returns to overview. Clicking or tapping a tile opens the existing larger view and holds direct viewing until the teacher backs out or closes the sidebar.
- [x] The student’s class circle describes the teacher’s sidebar. Collapsed means an orange dot and “Class panel closed”. Expanded means a red dot and “Class overview open”. For the student being hovered or opened, keep the red dot and add an eye with “Teacher is viewing your page”. Other joined students continue to see the overview state. Ended or expired classes clear these indicators. The explicit End class action remains in the live session record task.
- [ ] Two-student check: move A’s pen while B stays idle. Stop A for 7 seconds, then move again. Open the panel, hover A then B, leave the tiles, tap A, and collapse the panel. Verify both students’ icons at each transition and keep a stationary hover stable across preview refreshes.
