# Binder

Run `python3 classroom_server.py` from this directory and open
[http://localhost:8000](http://localhost:8000). Select **Open notebook** to enter
**My notebook**. Use **Notebooks** to open the shelf, create a book, or edit a
title on its cover. The bottom pager turns pages or adds a blank page. Tap the page count
or the upper-left **Pages** icon to open the thumbnail rail.

Use **Profiles** at the bottom left or **Try class demo** on the shelf. Teacher and
Student 1–3 have separate saved books in the browser. The Teacher profile
includes the original notebook.

Pan the page with the Hand tool, a finger, or a trackpad. Use a mouse wheel to
move vertically and Shift+wheel to move horizontally. With the page focused,
use the arrow keys to move in any direction.
On the Teacher page, press **T** to handwrite “Sketch y = 2x + 1” for the recording. Undo removes the whole cue.
Use **H** for Hand, **P** for Pen, **Ctrl+Z** to undo and **Ctrl+Y** to redo ink
and page edits. Use **Text**, then tap the page to type a block. Select a block
with **Hand** to move, edit, copy, or delete it.

As Teacher, open the round **Class** button at the top right, choose **Create
class**, and select **Copy code**. Switch to a student and choose
**Class → Join class**, then enter and submit the code. For simultaneous
classroom views, open a separate tab for each demo profile.
Joining shares the page that was open at the time. Turning pages keeps that
preview pinned. Use **Class → Share this page** to change the shared page. The teacher opens
**Class → Students** to see the live count and previews. The student sees
the **From your teacher** tray at the lower left. The teacher can review sent
snippets in the **Sent to class** tray.
Hover over **Lasso** or focus it to choose **Freehand** or **Rectangle**.
Select ink and choose **Send to class**. Students can browse delivered snippets
side by side and drag any one onto the page. Undo returns it to the tray.
Use **Hand** to select or move a placed snippet.
Drag its round corner handle to resize. The selection menu offers Copy, Paste
and Delete. You can also use **Ctrl+C**, **Ctrl+V** and **Delete**.
Use **Image** to add a PNG, JPEG or WebP file. Imported images use the same
selection and editing controls as snippets. Teachers can select either and
choose **Send to class** to deliver a copy to the student trays.
Switching profiles in the same tab resumes their class while the server stays
running. **Class → End class** saves the teacher's current page and all sent
snippets in send order to `.class-records/` on the server. Use `--records` to
choose another directory. Live classes reset when the server stops. Saved
records survive restarts.

Run `node --test --test-isolation=none tests/*.test.cjs` to check drawing, autosave,
and the Class panel. Run
`PYTHONDONTWRITEBYTECODE=1 python3 tests/test_classroom.py` to check class creation and joining.

Opening the notebook should feel like opening a paper notebook with a pen already in hand.

- [ ] Design one blank page that fills most of the screen. Give it a subtle edge and enough margin to recognise the sheet. Keep the writing area clear of controls.
- [ ] Choose the simplest maintainable drawing option for the intended devices. Reuse an existing library or platform feature that handles handwriting well.
- [ ] Make the first touch of the pen leave ink anywhere on the page. A tap makes a dot, a drag makes a continuous line, and lifting the pen ends that stroke.
- [ ] Write a short answer and sketch beside it on the intended device. Check that fast curves follow the pen, earlier marks stay visible, and writing still feels responsive as the page fills.
- [ ] Prioritise the pen tablet when choosing the drawing library and testing the demo. Handwrite a sentence at normal speed, dot the i’s, cross the t’s, and draw a few quick loops. Check that short marks register and the ink keeps up through tight turns.
- [ ] Give the demo a spacious, Goodnotes-inspired layout. Use a large white sheet with softly rounded corners on a muted blue-grey desk. Keep an even gutter around the sheet and use a change in surface colour to define its edge. At presentation size, the page should dominate the screen and the handwriting should be easy to read.
