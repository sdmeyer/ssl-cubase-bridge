# Design system

What every page of the app is made of. The parts are drawn once, in `bridge/ui/web/system.css`; a page's own style sheet
(`mirror.css`, `mapping.css`, `mixer.css`) places them and doesn't restyle them. The tokens they share are at the top of
`system.css` and `mirror.css`. To see them all on one page, start the app's server and open `system.html`.

![Every part of the design system](images/design-system.png)

## Three rules

1. **The accent says where you are and what you picked**: the page in the menu bar, the selected track and its insert, the plug-in
   in a list, a key on a drawing, the UF8's bank over the Mixer. In the menu bar it fills: the page you're on and, once you've chosen a color,
   the buttons of what's open. It is a plain gray until you choose a color. A **setting that's on is gray, light and raised**, never in the
   accent. Orange is something you changed; amber a lit key; yellow a controller's screen, green the app's own graphs and clock (or your color).
   A controller's key is drawn by `Look.key` and nothing else: **off** (no job) a dark cap, **dim** (a job, not on) its color backlit
   faintly without a glow, **lit** its color in full with a soft glow. Its sign is a path in `icons.js`, centered on the face above
   the key's front edge; every size is a part of the key's own.
2. **What you press stands up, what holds something is sunk in.** A button has light on its top edge and a shadow under it; a
   track, a field, a screen or a value box is dark with a shadow inside.
3. **Four sizes of text**: a page's title (22), a section's heading (15), a label (13), a note (12), and a 13 px bold heading inside a
   section. A heading is always larger or heavier than what it's over.

## Dark and light

The app is drawn dark. `theme.js`, first in every page's head, puts `data-theme` on `<html>` (Options > Look > Theme), and `light.css`,
the last style sheet, lays the light colors over the others: the same tokens with light values, then the few surfaces that name a color
of their own. Its grays are nearly white, with a hint of warmth. Three rules:

- What is a screen, a graph, a meter or a lamp on the hardware stays as it is, and so do the drawn controllers (`.face`, `#rig`),
  which take the accent's dark shades (`--d-pick` and the like).
- An accent of your own (`data-own` on `<html>`, bar.js) shows on the same parts as in dark; the gray one leaves them light.
- A value sits in a light box, sunken, its text in the middle.
- A new part that uses the tokens is light by itself; one with a color of its own needs a line in `light.css`. `test_the_light_theme`
  goes through the pages and names any text too faint for its background.

## Lettering

The app has three letterings (Options > Look), and `lettering.css` is the only place that names a font. Everything else uses its variables:

| Variable | For |
| --- | --- |
| `--font` | Text, headings, buttons |
| `--font-tight` | Small labels on keys, knobs, scales and inserts, where width is short |
| `--font-screen` | What a controller's screen shows |
| `--face` | What is printed on a drawn controller (`.lbl.print`) |

A new label must fit in all three: Gill Sans is the widest at small sizes. `ui.test_lettering` looks for text that is cut off.

## Which part for what

| For | Use | In the code |
| --- | --- | --- |
| One part of a panel or a page at a time | Tabs, underlined | `.tabbar` (`Look.tabs`), `.pagebar .tabs`, `.ccprof` |
| One of two to four, all in sight | Choice | `.pick2` (Options), `.seg` (pages) |
| One of more than that | A menu | `select` |
| On or off | Switch | `.toggle` with `.on`, or a checkbox |
| Several on at once, or one of many with short names | Tiles, with an icon where there is one | `.many`, `.sico`, `.skpills`, the Mixer's menu bar |
| What a list shows | Filter pills | `.chips` |
| A color of your own | Swatch, with Default once it's yours | `Look.swatch` |
| A color, mostly one of a few | The ready ones side by side, then a swatch for any other | `.cols` |
| Something that happens once | Button; `.primary`, in the accent, only for a dialog's answer | `button` |
| A group of settings | Section: heading, then its rows, a line before the next | `.obody b`, `.psec h3` |
| A group on a page | Card | `.card` |

A section on the Mixer's strips (screens, knobs, meters, panels) is the console's own look, in `mixer.css` and `finish.css`;
the controllers are drawn as the hardware is (`faces.js`, `mirror.js`).

`test_the_design_system` in `tests/ui/pages.py` compares the parts across the pages.
