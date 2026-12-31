# dsh-mobile

Mobile touch and keyboard improvements for DSH Web.

## Features

- 🧭 **Swipe navigation** — swipe right for the left sidebar, swipe left for the Session panel (Environment and Change requests) with fallback to the right sidebar, swipe back to close.
- ⏎ **Enter inserts a newline** — on touch-first devices, Enter in the composer adds a line and the Send button sends. Shift+Enter, Ctrl/Cmd+Enter, IME composition, and `/` or `@` menus keep their normal behavior.
- 📋 **Multi-line paste works** — every pasted line survives when inserting into existing text, including multi-item and rich clipboards on iPhone, iPad, and Safari. File and image pastes still use DSH's attachment handling.
- 👆 **Larger touch targets** — 44×44 hit areas for the small sidebar and panel header buttons.
- 🚫 **No browser back-swipe hijack** — horizontal browser back/forward swipes are disabled on touch devices.

## Install

```sh
dsh plugin --profile web add github:zhming0/dsh-mobile
# Or a pinned release:
dsh plugin --profile web add 'github:zhming0/dsh-mobile#v0.6.0'
```

The Web Plugins page also accepts the same Git spec. No build step is needed.

## Notes

- Requires DSH Web `>=0.4.0-rc.1 <0.5.0`; swipes apply below DSH's 1024px sidebar breakpoint.
- Swipes act when the finger lifts; panels do not follow the finger interactively. A browser's system edge swipe can still win at the screen edge.
- The composer fixes rely on current DSH and Lexical internals; a DSH upgrade that changes them may need an update.
