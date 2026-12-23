---
name: libresprite-animation
description: Create or edit looping pixel-art animations in LibreSprite MCP, including sprite poses, frame timing, GIFs, and sprite sheets. Use for idle loops, bounces, blinks, walk cycles, and animating an existing sprite.
---

# Animate a sprite in LibreSprite

Use the LibreSprite MCP tools. If they are unavailable, stop and point the user to the project's AI installation guide. Do not silently switch tools or modes.

1. **Identify the target.** Call `get_status`. For an existing sprite, call `get_sprite_info` and inspect it with `view_sprite` before modifying it. Confirm which document to edit if ambiguous. Create a separate canvas for new work. Use a new output path unless the user specifically requests overwriting a file.
2. **Choose the loop.** Record canvas size, transparent or opaque background, output format, pose order and frame durations. For a simple new sprite, start with 32×32 px and 4–8 distinct frames. Pick a fixed visual anchor: planted foot, ground line, or pivot. Vary spacing between poses as well as hold times so the action has weight.
3. **Build a key pose.** Put static background, shadow, moving body and optional effects on separate named layers. Draw the background before duplicating a frame. Block the body with `draw_ellipse`, `draw_polygon` or `draw_rectangle`; use `draw_rows` for precisely placed face details. Check the silhouette at native size before adding highlights.
4. **Build the remaining frames.** Use `add_frame` with `copy: true` so static pixels carry forward. Repose only moving layers: clear stale pixels with `erase_region` on that layer or use `move_pixels` for rigid shifts. Pass explicit `layer` and `frame` to every drawing call: coordinates start at 0 from the top left, frames at 1. Check `get_sprite_info` after edits that change the timeline. Avoid structural edits to an existing live document without warning: some operations reopen the tab and reset its native undo history.
5. **Set timing and inspect.** Call `set_frame_duration` with frame numbers for exceptions to the base hold. For GIF, prefer multiples of 10 ms. Use `view_sprite` with `allFrames: true` for short loops or inspect frames individually if needed. Compare the last pose to the first; remove accidental duplicate endpoints, ghost pixels, broken contact, or background flicker. Repeat the check after corrections.
6. **Save and export.** Keep an editable `.ase` with `save_sprite`, then use `export_gif` for playback and/or `export_spritesheet` with `columns` for game assets. Use integer scale for crisp previews. Report actual paths, logical canvas size, frame count and timing. Do not claim playback was verified if only the frame strip was inspected.

## Starter exercise: spring-loaded robot

On a 32×32 transparent canvas, set the ground line at y=27. Draw a separate two-tone shadow. Pose the little robot as rest (160 ms), compression (90 ms), lift (70 ms), apex (90 ms), fall (70 ms) and contact (90 ms). Keep the bottom aligned during compression; move the body up during lift and make the shadow narrower. Check contact → rest as carefully as lift → apex. Reuse this timing only as a starting point, not a template for unrelated subjects.
