# Changelog

What changed in each version of ProcessDevKill, written for the people who use it. This is the
English translation of [CHANGELOG.md](CHANGELOG.md), which is the original: when the two disagree,
the Spanish one is right.

**It starts at v1.10.0.** That is the first version whose release notes are published in both
languages, so that the app can show them in its own (T13-04). Earlier versions are only in
[CHANGELOG.md](CHANGELOG.md), in Spanish.

The publishing script takes the `## [X.Y.Z]` section of this file and adds it to the release notes
under the heading “English”. Without that section, the release is not cut. The tags in parentheses
are tasks from the [ROADMAP](ROADMAP.md).

## [Unreleased]

## [1.13.0] — 2026-12-24

A more Windows-like window: it opens where you left it, its title bar follows the app’s theme, and
the scroll bars are thin and have no arrows.

### Added
- **The window opens where you left it**: with its size, in its place, and maximized if it was. If
  it was on a monitor you no longer have, it opens centered. Until now, every start was at 1000×680
  and in the center. (T14-04)

### Changed
- **Scroll bars are thin and have no arrows**, like the rest of Windows 11. With a contrast theme
  they are still the ones Windows draws. (T14-05)

### Fixed
- **The title bar follows the theme you choose in Settings**: with Windows in dark mode and the app
  on “Light,” it stayed black above a white window. (T14-03)
- The README said that a process’s script and folder do not go into the history. Since v1.12.0 they
  are saved there, on your computer, and now it says so.

## [1.12.0] — 2026-12-24

Find it and close it without second-guessing: the batch dialog says what it closes, each row’s menu
opens the port and the project folder, and History remembers which project each process belonged to.

### Security
- `cookie`, `serde_json`, and `url`, dependencies that ship with the app, are updated to the
  versions that fix their security advisories (RUSTSEC-2026-0592, 0594, 0649, 0650, and 0659), and
  `tokio`, for RUSTSEC-2026-0386.

### Added
- **Each row’s menu opens the port in the browser**: “Open http://localhost:3000” is its first
  entry, above the copy ones. (T14-09)
- **And it opens the project folder in File Explorer**: “Open the ‘tienda-api’ folder.” If Windows
  does not allow reading it — a process running as administrator, with the app not elevated — the
  entry is disabled and says so. (T14-10)
- **A “⋯” button next to Kill opens that same menu**, which until now only appeared with a
  right-click or Shift+F10, and nothing said it was there. At high zoom it hides, to leave room for the name;
  there, the menu is still on the right-click. (T14-09)
- **Searching for `:3000`, with the colon, finds only port 3000**: without it, “3000” also finds
  port 30001 and PID 13000, as before. (T14-08)
- **History says which project each process belonged to**: under “node.exe” come its folder and
  its script, as in Processes, and the summary of a batch names the folders (“tienda-api ×3 ·
  mi-web”). What was closed before this version still shows as it always did. (T14-11)

### Changed
- **The dialog for closing several processes says which ones**: each with its folder, its script,
  and its ports, up to six and “and 20 more” after them. With only one, it names it in the
  sentence; with a filter that left one, it said “This will close every process in the filtered
  list.” (T14-07)

### Fixed
- **At high zoom, with the sidebar hidden behind ☰, the page had no main heading** for screen
  readers, which use it to find their way. It came from v1.11.0.

## [1.11.0] — 2026-11-17

A more Windows-like Processes view: it starts sorted by port, tells you who holds a port, works
with clicks, F6, and zoom, uses the system typeface, and shows ports again on Windows 11 Insider.

### Security
- Updates `quinn-udp`, a dependency of the updater’s connection, to the version with the fix for
  RUSTSEC-2026-0538 (a receive loop that could keep spinning).

### Added
- **The “Not running as admin” notice in the sidebar can be hidden** with the X in its corner,
  and it stays hidden after the app restarts. To see it again, go to *Settings → System → Show a
  notice in the sidebar when running without rights*. (T14-28)
- **Searching for a port that no watched process holds now tells you who holds it**: “Port 3000
  is held by wslrelay.exe (PID 4120), which the app does not watch,” with a button to watch it. If
  a watched process that the filter leaves out holds it, it says so too. (T14-34)
- **Clicking a row selects it**, as in Task Manager: Ctrl+click adds or removes another, and
  Shift+click selects the range. Selecting never closes anything; each row still has its
  checkbox. (T14-37)
- **F6 and Shift+F6 move between the sidebar, the view’s header, and the table.** (T14-37)
- **At high zoom, the sidebar hides behind a ☰ button** in each view’s header and opens on top,
  as in Windows 11 Settings; Escape or a click outside closes it. At 200 %, the table gets the full
  width and a single scroll bar. (T14-37)
- **Table headers use normal capitalization** (“Process,” “Port”), as Windows lists do, instead
  of all caps. (T14-36)
- **The app uses the Windows 11 typeface, Segoe UI Variable** — the one in Task Manager and
  Settings — instead of Geist. On Windows 10 it uses Segoe UI. (T14-36)

### Changed
- **The process table now starts sorted by port**, lowest first, with the ones that listen on
  none at the end — the row holding port 3000 is there without searching for it. It used to start
  by RAM; that order is still one click away, on the “RAM” header. (T14-33)
- **From the search box, the Down arrow or Enter takes you to the first row** of the table,
  instead of ten presses of Tab that went through Nuke All. (T14-33)
- **Under each process, the project folder now comes before the script** (`mi-web · vite`) — in a
  narrow window or with zoom, what gets cut is the script, not what tells the rows apart. The
  Delete confirmation and the closing notice name it too: “node.exe in mi-web”. (T14-32)
- **With the window maximized, the port stays next to its process**: the name column no longer
  stretches to the edge, and the space left over stays blank on the right. At 1920 px there were
  more than a thousand empty pixels between the two. (T14-19)
- **A calmer Processes view at rest**: a process with no CPU shows its “0.0%” without the empty
  bar underneath; the number next to the search box only appears when the list is filtered, and
  says out of how many (“3 of 17”); and “Close process”, in the row menu, has a circled X instead of
  a skull. (T14-35)

### Fixed
- **On recent Windows 11 Insider builds, the app showed no ports at all.** Windows reports the
  state of connections in a way the app did not recognize, so it discarded every one of them. The
  app now asks Windows directly for the list of listening ports.
- **With the keyboard, you can see which row of the table you are on**: it gets its outline and
  lights up as it does under the pointer. Until now the outline was never drawn, in the light or
  dark theme, and the only clue was that the row’s Kill button turned red. (T14-31)

## [1.10.7] — 2026-10-26

Security fixes in the updater’s connection.

### Security
- The connection the app uses to check for and download updates now runs on a version of rustls
  with the October fixes — among them, it no longer accepts intermediate certificates that had
  been distrusted (RUSTSEC-2026-0346 to 0349, 0382, and 0383).

## [1.10.6] — 2026-10-05

The process table, with the keyboard: arrow keys to move and Delete to close.

### Added
- **The process table works with the keyboard like a Windows list.** The arrow keys, Home, and End
  move the active row, Space selects it, and **Delete closes the process, asking first**. On a
  protected row, Delete does nothing. The Kill button still closes without asking. While you move
  through it with the keyboard, the rows stay where they are. (T14-14)

### Changed
- **Tab enters the table only once**, on the active row, instead of stopping at the checkbox and
  the Kill button of every row: one pass through the Processes view goes from 74 stops to 24.
  After closing a process, the focus moves to the next row. (T14-14)

## [1.10.5] — 2026-10-05

Settings, split into sections: it is no longer a page four screens long.

### Changed
- **Settings is divided into six sections**, each with its own button under “Settings” in the
  sidebar: General, System, Watching, Automation, Updates, and About. It used to be one long page,
  and getting to “Updates” meant scrolling through four screens. With the window at its default
  size, no section needs scrolling. The global shortcut and administrator rights move to
  “System.” The new-version and administrator notifications take you to their section, and
  coming back to Settings opens the last one you were looking at. (T14-24)

### Fixed
- With the app in Spanish, the sidebar subtitle no longer says “Process Manager”: it says
  “Gestor de procesos.” (T14-27)

## [1.10.4] — 2026-10-05

The process table: rows of the same height, Kill always in view when zoomed, and the focus where
it belongs after closing with the keyboard.

### Fixed
- **A process with several ports no longer triples the height of its row.** You see the first one
  and how many more there are (“3000 +5”); the full list shows on hover and in “Copy ports,” and
  the search box still finds the process by any of them. (T14-06)
- **With zoom, Kill no longer ends up behind the scroll.** When the table does not fit, the
  “Uptime” and “PID” columns are hidden first — both are in the row menu — and if you still have
  to scroll it, Kill stays fixed on the right. (T14-17)
- **After closing a process with the keyboard, the focus is no longer lost**: it moves to Kill on
  the next row; after closing several at once, to the first row left; and if none is left, to the
  search box. (T14-13)

## [1.10.3] — 2026-10-05

The window stops behaving like a web page: no browser menu and no reloads. Plus five more fixes
in notifications, the sidebar, zoom, and Services.

### Fixed
- **Right-clicking no longer opens the browser menu**, with “Back,” “Refresh,” and “Print” in
  the Windows language. It still opens in the search box and in text fields, where you need it to
  copy and paste, and each row keeps its own menu. **F5 and Ctrl+R refresh the list** instead of
  reloading the window, which lost the search, the filter, the sort order, and the selection;
  Ctrl+P, Ctrl+G, Ctrl+U, F3, and F7 no longer do anything. (T14-02)
- **The new-version notification takes you to “Updates,”** with “Download and install” in view:
  it used to leave you at the top of Settings, three screens away from the button. And “Settings”
  carries a mark in the sidebar while a version is waiting. (T14-12)
- **An error notification stays until you close it**, with its own button. It used to disappear
  after four seconds, even when it carried a file path and the Windows error. Success
  notifications still go away on their own. With the app in Spanish, the notification area is no
  longer announced in English. (T14-15)
- **“Settings” no longer ends up behind the sidebar scroll** when five or more runtimes have
  processes: the four views are always visible, and what scrolls is the list of filters. (T14-16)
- With zoom, the “Ctrl F” hint no longer covers the search box text, and when the header gets
  narrow the search box moves to a second row instead of becoming unusable. (T14-18)
- In Services, with a small window, the service name is readable in full — “postgresql-x64-17”
  and not “postgre…” — the “Startup” column takes less room and the start or stop button shrinks
  to its icon. (T14-20)

### Internal
- The tests that run the app press real keys and count the app's windows, to see what happens
  outside the page. (T14-02)

## [1.10.2] — 2026-10-05

The app under a Windows contrast theme: it shows again what is on, what is selected, and where the
focus is.

### Fixed
- **With a Windows contrast theme, the app was readable but did not show what state anything was
  in.** The switches in Settings looked empty whether they were on or off — including the ones
  for Auto-Kill and the global shortcut — the selected option for Language and Theme, the active
  view, the active filter, and the selected row looked like all the others, and you could not see
  where the keyboard focus was. All of that now uses the theme's colors. (T14-22)
- With a contrast theme, the CPU and RAM bars and each service's status dot were not drawn.
  (T14-23)

### Internal
- The design audit can be repeated: a script walks through the app and leaves the screenshots and
  the measurements. (T14-01)

## [1.10.1] — 2026-10-03

The sidebar filters, your choice, and three more checks before each version is published.

### Added
- **The sidebar filters can all be shown.** Since v1.10.0, only the runtimes that have at least
  one process appear. With the new switch in Settings → General, “Always show every runtime”, all
  seven are always shown, with a count of zero. It is off by default. (T13-07)

### Internal
- The tests that drive the running app now check three things that until now only had
  separate tests: that an installer changed after it was downloaded is not installed and is
  deleted, that an internal failure leaves its line in the log, and that “protected” is not
  shown when the setting could not be saved. (T13-05, T13-06)

## [1.10.0] — 2026-10-03

Java, Deno, and Bun, watched out of the box, and release notes in English too.

### Added
- **Java, Deno, and Bun are watched out of the box**, each with its own icon, filter, and entry in
  the tray menu. A Java row shows its main class or its `.jar`, and a Deno or Bun row shows the
  script or the task (`bun run dev` → `dev`). If you run a Java program that is not for
  development, protect it in Settings: Nuke All, the tray, the shortcut, and Auto-Kill would close
  it. (T13-01)
- **Release notes in English.** With the app in English, Settings shows what is new in a version
  in English. Versions published before this one only have notes in Spanish. (T13-04)

### Changed
- The sidebar only shows filters for the runtimes that have processes, plus the one that is
  selected. With six built-in runtimes, showing all of them did not fit. (T13-01)

### Internal
- Eight development dependencies were updated because of security advisories (`undici`, `hono`,
  `brace-expansion`, `ip-address`, `fast-uri`, `js-yaml`, `vitest`, and `qs`). None of them ships
  in the installer. (T13-02)
- The publishing script now also writes the version to `package-lock.json`, which had been left
  at v1.5.3.
- The tests that drive the running app can now also be started on GitHub, by hand: the runner
  handles them, in about 10 minutes. They still do not run on every push. (T13-03)

[Unreleased]: https://github.com/xfiberex/ProcessDevKill/compare/v1.13.0...HEAD
[1.13.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.13.0
[1.12.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.12.0
[1.11.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.11.0
[1.10.7]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.7
[1.10.6]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.6
[1.10.5]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.5
[1.10.4]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.4
[1.10.3]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.3
[1.10.2]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.2
[1.10.1]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.1
[1.10.0]: https://github.com/xfiberex/ProcessDevKill/releases/tag/v1.10.0
