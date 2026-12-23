---
name: libresprite-pixel-studio
description: Design and produce original, editable pixel-art scenes, character sprites, props, icons, game UI mockups and ambient loops in LibreSprite MCP. Use when composition, palette, depth, lighting, readable silhouettes or art direction matter.
---

# Pixel art studio for LibreSprite MCP

Make editable raster artwork, not a game engine or runtime shader. Use the user's brief and supplied references as constraints. Extract useful traits from a reference (framing, value contrast, materials or movement) without importing it into the canvas unless the user requests that.

## Plan the image

- Specify the deliverable, native dimensions, intended display scale, and whether the background must be transparent. Pick a resolution that lets the smallest *important* feature read, not merely the smallest possible canvas.
- Write a compact art direction: subject and focal point, viewing angle, light direction, dominant hue, accent hue, and one texture motif tied to the setting. Choose one main contrast, such as cool machinery against warm lamps; reserve the brightest accent for a reason.
- Assign named layers in compositing order (bottom to top). Give each layer an actual editing purpose: backdrop, occluding shapes, character, ground contact, accents, or moving effects. A transparent game sprite does not need scene depth layers.

## Paint in reviewable passes

1. **Choose the destination.** Call `get_status` and inspect an existing sprite before changing it. Do not overwrite unrelated art. For new work use `create_canvas` and `add_layer`. Use explicit layer names and 1-based frames for targeted edits; drawing coordinates are 0-based.
2. **Block the major masses.** Draw with `draw_polygon`, `draw_rectangle`, and `draw_ellipse`. At native size, check the focal silhouette against its neighbors and revise crowded edges first. Leave quiet areas to give important details room.
3. **Separate distance and form.** In scenes, use overlaps and simpler shapes for the distance; reserve sharp local contrast and texture for focal or near objects. Use `generate_color_ramp` for starting colors and pick a few shared shades so materials belong together. Paint light manually as deliberate clusters: a softer reflection on cloth, a narrow edge on metal, a contact shadow at a support. Put extra local light on its own layer if it needs to animate.
4. **Place details deliberately.** Use `draw_rows` for tiny motifs and `draw_pixels` for isolated accents. Build clusters that reinforce the material or edge. Remove single-pixel noise and conflicting light directions before adding more detail. Use `view_sprite` at the full canvas and in a selected region; use `read_rows` or `get_color_stats` if a color, boundary, or transparent edge needs checking.
5. **Add motion only if it serves the image.** For a short ambient loop, give the scene one primary event and one reaction (for example a lamp flickers and its reflected patch changes). Keep scenery intact with `add_frame` using `copy: true`; clear stale pixels only on the moving layers. Use the separate animation skill for pose construction, timing and loop checks.
6. **Deliver editable and flattened outputs.** Inspect the final composite and any requested transparent edges. Use `save_sprite` for the layered `.ase` and the appropriate export tool for PNG, GIF or a sheet. For pixel-perfect enlargement use an integer export scale where supported. Report what was produced and what was visually checked. Do not enable arbitrary script execution for drawing tasks.

## What to check by deliverable

| Deliverable | Check before export |
| --- | --- |
| Scene or poster | Subject reads without textures; foreground overlaps clarify depth; brightest pixels support the focal point. |
| Character or prop | Shape reads unlit and on both light and dark backgrounds; stance and facing survive at 1×; anchor is consistent across frames. |
| Icon or UI mockup | Consistent stroke weights, margins and value hierarchy across the set; mockup is artwork, not an interactive UI. |
| Ambient loop | Stationary layers stay stable; reactions visibly follow their cause; the last-to-first transition has no unintended jump. |

Example: for a rainy tram stop, block the canopy, tram and puddle as separate masses. Light one opening under the canopy and reflect only that opening in the puddle. Animate raindrops on their own layer so checking or reworking rain never alters the architecture.
