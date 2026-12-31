# dsh-mobile

Touch and keyboard fixes for DSH Web on phones and tablets.

## Problems it fixes

- **Side panels require buttons on touch screens.** Swipe right to open the left sidebar; swipe left to open the Session panel (Environment and Change requests), or the right sidebar when the Session panel is unavailable. Swipe back closes the open panel. Gestures run below DSH's 1024px sidebar breakpoint, so desktop and wide layouts are untouched.
- **Enter sends instead of inserting a newline on a touch keyboard.** On touch-first devices (`pointer: coarse`), plain Enter in the composer inserts a newline and the Send button sends. Shift+Enter, Ctrl/Cmd+Enter, IME composition, and open `/` or `@` menus keep their normal behavior.
- **Pasted multi-line text loses lines.** Multi-line paste keeps every line when inserted into an existing draft. On iPhone, iPad, and Safari, multi-item and rich clipboard payloads are recovered from the clipboard as well. File and image pastes still go through DSH's own attachment handling.
- **Browser edge swipes and small header buttons.** Horizontal browser back/forward swipes are disabled on touch devices, and the small sidebar and panel header buttons get 44×44 touch targets.

## Screenshots

<p align="center">
  <img src="docs/session-panel.png" alt="Session panel opened by swiping left on an iPad" width="340">
  &nbsp;&nbsp;
  <img src="docs/multiline-composer.png" alt="Three-line prompt in the phone composer" width="200">
</p>

## Install

Install from GitHub:

```sh
dsh plugin --profile web add github:zhming0/dsh-mobile
# Or a pinned release:
dsh plugin --profile web add 'github:zhming0/dsh-mobile#v0.6.0'
```

The Web Plugins page also accepts the same Git spec. No build step is needed.

## Requirements

- DSH Web `>=0.4.0-rc.1 <0.5.0`.
- The stock Web client layout and Session panel plugin; the right sidebar is used as a fallback when the Session panel is unavailable.

## Known limitations

- Swipes decide after the finger lifts; panels do not follow the finger interactively.
- A phone browser's system back swipe can still win at the screen edge. Start away from the edge or add the page to the home screen.
- The composer fixes rely on current DSH and Lexical DOM/editor internals; a DSH upgrade that changes them may need a plugin update.
