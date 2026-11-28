# Binder styling guide

The first thing a presenter should see is paper they can write on. Give the controls personality through rounded lettering, solid colour and small movements that explain what just happened. Keep the middle of the page open for handwriting.

## The floating class circle

Place a 48 px circle over the page, 24 px in from both top and right on a desktop. In a narrow demo pane use 16 px, plus any device safe area. Keep clear paper visible on **all four sides**, including between the circle and the writing toolbar. The circle holds its position while the notebook pans. Leave out the header strip, connector, border ring and shadow. A pale blue fill and a centred 22 px group icon give it enough presence.

On tap, reveal “Join class” and “Create class” below the circle. Each action gets its own label-width rounded rectangle, aligned to the circle’s right edge, with 8 px of visible page between actions. The area around and between them stays transparent. Tap again to fold them away. Keep the circle itself still.

Use a 36 px visible pill inside a 44 px pen target so the 48 px circle remains the primary control.

## Colour, type and scale

| Element | Starting value |
|---|---|
| Paper and ink | Warm off-white paper (#FAF9F6), deep blue-black labels and icons (#22334A) |
| Controls | Cool mist (#EDF2F7) at rest, powder blue (#DCEAF9) on hover, stronger blue (#C3DAF4) for selection. Pair the selected tool with a distinct icon treatment. |
| Type | Nunito, falling back to system sans-serif. Use 14 px semibold labels and 13 px medium counters. Tabular numerals keep counts steady as they change. |
| Shape and spacing | 12 px corners on small rectangles, 16 px on trays, fully round circles and count pills. Use 4, 8, 12, 16 and 24 px spacing steps. |
| Icons and input | Use one family of rounded outline icons at 20–22 px. Keep pen targets at least 44 px across in both dimensions. Show a clear focus outline for keyboard use. |

Use solid fills throughout. Leave out gradients, gloss and elevation shadows. Reserve strong colour for the active tool or a meaningful class state. Keep the pen’s ink swatches faithful to the colour they actually draw.

## Apply it across the workspace

- **Notebook shelf.** Use solid covers with a narrow, darker spine. Place the editable title on the cover and give each book a clear Open action. Use the stronger blue for New notebook and a mist fill for Try class demo.
- **Page controls.** Place a small Notebooks pill directly to the right of the Pages icon at the top left. Put the profile switcher at the bottom left. Float the pager at the bottom edge and use tabular numerals. The left rail scrolls independently, with page numbers below the previews and a blue outline on the current page.
- **Writing bar.** Float one compact bar above the paper. Group Pen, Lasso and Hand together. Use icon-only writing controls. Group Undo and Redo after the colour swatches, with a divider before the pair. Selecting Lasso highlights it in place. Finishing a selection reveals a small “Send to class” action beside the selected ink. Class membership controls belong to the detached circle.
- **Dropbox.** Anchor the tray at the lower left using the same outer gutter. Use a grey-blue fill, fine dashed edge, white thumbnails and “2 of 3” pill inside the upper-right corner. Show several thumbnails side by side and scroll horizontally at the tray’s width limit. Keep thumbnail heights bounded.
- **Image and snippet selection.** Use a light solid border on placed items and four short blue tabs centred on the edges of every placed frame. Use a small round resize dot with a 44 px pen target. Keep Copy, Paste and Delete in a flat strip beside the selection. Offer Send to class in the same strip while teaching.
- **Teacher sidebar.** Repeat the same rounded icon targets in the collapsed rail. On expansion, align each name with its preview. The focused student gets a stronger tint. The student’s class circle uses distinct group, overview and eye symbols alongside the agreed state colours.
- **Narrow and split-screen.** Preserve type and pen target sizes. First reduce gaps, then tuck secondary pen settings behind their tool. Reserve the class circle’s footprint. Keep Pen and Lasso reachable and avoid a lone Undo wrapping onto another line.

## Motion and review

Let the class actions fade in while travelling about 4 px down from the trigger over 150 ms, easing out. Reverse the movement over 100 ms on close. A tool press changes fill immediately. Ink follows the nib directly. With reduced motion enabled, switch states in place.

Review the blank notebook, open class menu and a delivered snippet at full width and at the actual split-screen pitch width. Check that paper shows through between menu actions, the circle stays detached when the sidebar opens, and the teacher can reach Lasso and send a question without moving or resizing the demo windows.
