# dsh-mobile

Mobile touch and input improvements for the DSH Web client.

This is a standalone DSH Web bundle. It does not depend on `dsh-yawn` or the
control-plane sandbox features.

## What it does

- **Swipe between side panels** in the narrow (below 1024px) layout — phones,
  including landscape, and iPad portrait widths (744, 768, 820, 834px):
  - Swipe right to open the left sidebar. If the Session panel or right sidebar is open, swipe right closes it instead.
  - Swipe left to open the **Session panel** (Environment and Change requests) when the stock Session panel plugin is present and available; otherwise it opens the right sidebar. If the left drawer is open, swipe left closes it instead.
  - The right sidebar (files, terminal, previews) stays reachable from its header button when the Session panel takes the swipe.
  - Below 768px the left sidebar is a drawer and the right sidebar opens fullscreen. From 768px to 1023px the left sidebar expands from its rail and the right sidebar opens as a docked column. The Session panel opens as its own overlay.
  - The panels use DSH's own open/close animations; the swipe decides at the end of the gesture.
- **Stops horizontal browser back/forward swipes** on coarse pointers by setting `overscroll-behavior-x: none` on the page viewport.
- **Larger touch targets** for the small left-sidebar, right-sidebar, and sidebar-collapse buttons: the invisible hit area is 44×44px while the visible 28×28px control stays unchanged.
- **Multi-line composer input on touch-first devices**: when the primary pointer is coarse (`pointer: coarse`), plain Enter in the message composer inserts a line break instead of sending, so multi-line prompts work with an on-screen keyboard; the Send button still sends. Shift+Enter, Ctrl/Cmd+Enter, IME composition, and open `/` or `@` suggestion menus keep their stock behavior. Mouse-first desktops keep Enter-to-send.
- **Reliable multi-line paste on touch devices**: pasting plain text with line breaks inserts them through Lexical's raw-text path instead of one text node, so every pasted line survives when the caret is inside existing text. On WebKit (iPhone, iPad, and Safari) the plugin also rereads the clipboard for multi-item plain text and rich clipboard payloads whose paste-event flavors only expose the first line. File and image pastes still go through DSH's own attachment intake.

The swipe gestures only listen to touch events and only act when the app frame is narrower than DSH's 1024px sidebar auto-collapse breakpoint, so desktop layouts and wide iPad layouts with the persistent sidebar keep their panel behavior. Enter-to-newline only applies to primary coarse-pointer devices.

A swipe may start on chat text, buttons, links, or sidebar and panel rows; an ordinary tap still clicks the control, while a horizontal drag becomes a swipe. Gestures are ignored when they start on typing controls, sliders, dockkit tabs and drag handles, the terminal, open dialogs or menus, or a horizontally scrollable surface that can still move in the swipe's direction. A long press does not trigger a swipe.

For slower tablets, the touch-move listener exists only while a candidate touch is down, is dropped as soon as the touch is recognised as vertical scrolling, and gesture timing uses the input events' own timestamps rather than handler time, so a busy main thread does not make a quick swipe look like a long press.

## Requirements

- DSH Web `>=0.4.0-rc.1 <0.5.0` (built against `0.4.0-rc.1`).
- The stock Web client layout (`@deepseek-ai/dsh-client-ui-layout`), the Session panel (`@deepseek-ai/dsh-client-ui-session-panel`) for the left-swipe target, and, as a fallback, the right sidebar (`@deepseek-ai/dsh-client-ui-sidebar-right`). The left gesture still works if either panel plugin is disabled.

## Install

Install straight from this Git repository:

```sh
dsh plugin --profile web add github:zhming0/dsh-mobile
# Or a pinned release:
dsh plugin --profile web add 'github:zhming0/dsh-mobile#v0.6.0'
```

The Web Plugins page also accepts the same Git spec when it installs an
external bundle. The runtime files are committed, so a Git install does not
need a build step.

From a local checkout:

```sh
dsh plugin --profile web add ./path/to/dsh-mobile
```

Disable or remove the bundle on the Plugins page to turn the behavior off;
nothing else in the profile changes.

## Development

There are no dependencies and no build step. Edit `client.js` for the browser
half or `index.js` for the inert host row, then run:

```sh
node --test
```

`npm run check` also syntax-checks both JavaScript files and runs the tests.
CI runs the same checks.

## Known limitations

- The page side-panel state comes from the layout frame's `data-sidebar-collapsed` attribute (found through `data-shell-overlay`, with `data-sidebar-drawer` as a fallback) plus the public `ctx.layout` and `ctx.sidebarRight` services. The Session panel has no public toggle service yet, so its header toggle (`[data-session-panel-toggle]`, `aria-expanded`, `aria-disabled`) and `[data-session-panel]` are used. A future DSH release that renames those attributes or changes the services needs a plugin update; the `engines.dsh` range keeps an untested DSH release from selecting it.
- Enter-to-newline relies on the composer's `[data-composer-input]`, `[data-composer-card]`, `[data-trigger-menu]`, and `data-composer-composing` DOM markers, and on DSH treating Shift+Enter as a line break. A future DSH release that changes them needs a plugin update.
- Multi-line paste handling uses Lexical's root-element editor binding (`__lexicalEditor`), its `_selection` object, and `insertRawText`; the WebKit path also uses `navigator.clipboard.read()`. A future DSH or Lexical change to those internals needs a plugin update.
- The gesture toggles panels after the finger lifts; it does not drag the drawer interactively.
- On a phone browser, an edge swipe can still be claimed by the operating system's own back gesture. Swipes that start away from the screen edge work; adding the page to the home screen as a standalone app avoids the browser gesture.
- Mobile settings navigation, terminal modifier keys, and other touch-target sizes are not changed by this package.
