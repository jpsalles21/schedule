# Mockups

Plain HTML and CSS, with no build step, to discuss the product before writing the agenda code. It sits outside the workspaces and shares nothing with `apps/`.

- `index.html`: the site (`/`), a macOS Terminal window with the whole day, from 00:00 to 23:59.
- `admin.html` and `admin.css`: the editor (`/admin`), a terminal app in panes.
- `mock.js`: sample data, rules, the command line and the parts of the screen both pages share.
- `style.css`: the look. The background blur and the glass clock are set here.
- `wallpaper.webp`: the background landscape. It is original, rendered by `wallpaper.py`, because Apple's wallpapers are copyrighted.
- `archive/`: earlier directions, not deployed.

The site and the admin show the same picture: the 24 hours running vertically, top to bottom, on any screen. What you edit in the admin is what people see.

## Commands

Both pages have a working prompt. Commands shown on screen can be clicked, ↑ and ↓ walk the history, Tab completes, and typing anywhere goes to the prompt. Anything else prints `zsh: command not found`.

On the site and the admin:

```text
now  when  free  busy  today  tomorrow  prev  next  month  clear  help
day <date>    fri, nov 24, 11/24, +2 (a date alone works too)
```

Only in the admin, where these change the agenda:

```text
free 11                 free from 11:00: the block ends there
free 14-15              open a gap in the day
free day                clear the whole day
busy 14-16              add a busy block
busy 16-18 airport      add one with a type
flight nov 27 7-13      the type as a command, on any day
busy 1h                 busy from now, for 1h
delay 30m               the current block runs late
rm 14                   remove the block at 14:00
undo  redo  reset
```

They act on the day on screen, unless a date is given. `delay` and `busy 1h` always act on now. On the site, a command that would change the agenda answers that the terminal is read-only.

## Admin

The left pane is the day. The right column is for fixing things: "right now", then "this day", or "edit block" while a block is selected.

- Dragging on the day adds a block, and double-clicking adds one hour. On a phone, tap.
- Dragging a block moves it, and its edges resize it.
- The type is picked in "edit block", with one click.
- "right now" fixes the day in one tap: finished early, running late, got busy.
- A block or a whole day can be copied to other days.
- Everything goes into the history, with undo and redo (⌘Z and ⇧⌘Z).

The hints at the bottom follow what can be done at that moment.

The data is made up and "now" is fixed at November 20, 10:40. The mockup does not convert time zones: in the app, each viewer sees the times in their own device's zone.

Admin changes stay in the browser's `localStorage`. With the site open in another tab, a change shows up on its own. Each day has its own link (`/#2026-11-23`).

To publish, with the `schedule-mockups` project on Vercel:

```bash
bun run mockups:deploy
```

Only the files allowed in `.vercelignore` are uploaded. The address is `schedule-mockups-eta.vercel.app`: `schedule-mockups.vercel.app`, without `-eta`, belongs to someone else.
