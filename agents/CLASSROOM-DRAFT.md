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
- [x] Show one pending thumbnail at a time. When there are several, show pen-sized previous and next buttons and put the count, such as “2 of 3”, in a small rounded pill at the top right inside the lower-left tray. Keep snippets in arrival order. A new arrival updates the count and leaves the current preview selected. After placement, show the next pending snippet, or the previous one if the last was placed. Return to the empty tray when all have been placed.

## Teacher sidebar

- [x] When collapsed, show one student icon per joined student. A coloured dot means “Recent edit”; a muted dot means “No recent edit”. For the demo, try a 30-second window after adding ink or placing a snippet. Panning, joining and receiving a snippet leave the timer alone.
- [x] Expand the rail to show named page previews. Click or tap one to open a larger view. Return to the list or switch students. Use explicit selection for the demo; leave hover-to-preview for later.
- [x] Give the student class button three states. With the rail collapsed, show the ordinary joined icon. With previews visible, show an overview icon and the label “Teacher has class overview open” in the menu. For the selected student, show a stronger tint and an eye with “Teacher is viewing your page”. Other students show overview only while their previews are displayed.
- [ ] Check with two students. Have one write, expand the rail, select each student in turn, then collapse it. Check the recent-edit dot expires and each student’s viewing indicator follows the visible teacher view. Clear viewing indicators when the teacher leaves.
