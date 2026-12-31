/**
 * Mobile touch gestures and composer input for the DSH Web client.
 *
 * In the narrow layout (below 1024px, matching DSH's sidebar auto-collapse
 * breakpoint), a quick horizontal swipe opens or closes a side panel. Below
 * 768px the left sidebar is a drawer and the right panel opens fullscreen;
 * between 768px and 1024px the left sidebar is a collapsed rail and the
 * right panel opens as a docked column. That range covers phones and iPad
 * portrait widths (744px, 768px, 820px, 834px):
 *
 * - swipe right opens the left sidebar
 * - swipe left opens the Session panel (Environment, Change requests) when
 *   available, otherwise the right sidebar
 * - swiping back across an open panel closes it
 *
 * Panels are opened and closed through the public `ctx.layout` and
 * `ctx.sidebarRight` services. The gesture only listens to touch events, and
 * only below the narrow-layout breakpoint, so desktop layouts are untouched.
 *
 * The package also stops horizontal browser back/forward navigation on
 * coarse pointers (`overscroll-behavior-x: none`) and gives the small header
 * panel controls a larger invisible touch target.
 *
 * On touch-first devices (`pointer: coarse`), plain Enter in the composer
 * inserts a line break instead of sending, so multi-line prompts work with an
 * on-screen keyboard; Send still sends. IME composition, open trigger menus,
 * and modifier combinations keep their stock behavior.
 *
 * Composer paste on touch-first devices writes through Lexical's raw-text
 * path so multi-line pastes keep every line when inserted into an existing
 * draft. On WebKit the paste also rereads multi-item plain-text clipboards.
 *
 * Touch handling is arranged for old tablets: touchstart only does cheap
 * checks, the non-passive move listener exists only while a candidate touch
 * is down and is dropped as soon as the touch turns out to be a vertical
 * scroll, style and scroll checks run once when the gesture locks, and
 * gesture timing uses each event's own timestamp (so a busy main thread
 * cannot make a quick swipe look like a long press).
 */
window.__ModuleLoader__.load({
  id: "@zhming0/dsh-mobile",
  factory: () => {
    const module = { exports: {} };
    const exports = module.exports;

    const MODULE_ID = "@zhming0/dsh-mobile";
    const STYLE_ATTRIBUTE = "data-dsh-mobile-styles";
    /**
     * Matches ui-layout's SIDEBAR_AUTO_COLLAPSE. Below this width the sidebar
     * auto-collapses (drawer below 768px, rail from 768px), while 1024px and
     * wider use the persistent desktop sidebar.
     */
    const NARROW_LAYOUT_MAX_WIDTH = 1024;

    /**
     * Typing controls, custom drag surfaces, and widgets with their own
     * horizontal gesture keep the touch. Buttons and links are intentionally
     * absent: a short horizontal drag on a button is a swipe, while an
     * ordinary tap still clicks it.
     */
    const IGNORED_SELECTOR = [
      "input",
      "textarea",
      "select",
      "label",
      '[contenteditable]:not([contenteditable="false"])',
      '[role="slider"]',
      '[role="switch"]',
      '[role="checkbox"]',
      '[role="radio"]',
      '[role="combobox"]',
      '[role="textbox"]',
      '[role="spinbutton"]',
      "[data-dockkit-tab]",
      "[data-dockkit-float-title]",
      "[data-dockkit-split-control]",
      "[data-dockkit-divider]",
      "[data-sidebar-terminal]",
    ].join(",");

    const OVERLAY_SELECTOR = [
      '[role="dialog"][aria-modal="true"]',
      '[role="alertdialog"][aria-modal="true"]',
      '[role="menu"]',
      '[role="listbox"]',
    ].join(",");

    // Horizontal intent needs real travel; a fast flick can be shorter.
    const HORIZONTAL_SLOP = 10;
    const LONG_PRESS_MS = 450;
    const QUICK_FLICK_MS = 250;
    const QUICK_FLICK_DISTANCE = 36;
    const COMPOSER_INPUT_SELECTOR = "[data-composer-input]";
    const COMPOSER_MENU_SELECTOR = "[data-trigger-menu]";
    // Match the composer keymap's own post-composition window so we never
    // skip an Enter that DSH would treat as a send.
    const COMPOSITION_GRACE_MS = 10;
    const REFERENCE_PLACEHOLDER_RE = /[\uE100-\uE11D\uFFFC]/gu;

    /** Inject the shared stylesheet; callers remove the returned element. */
    function installStyles() {
      const style = document.createElement("style");
      style.setAttribute(STYLE_ATTRIBUTE, "");
      style.textContent = `
@media (pointer: coarse), (any-pointer: coarse) {
  html, body {
    overscroll-behavior-x: none;
  }

  /* Expand the header panel controls to a 44px touch target without
     changing their layout box or painted size. */
  [data-sidebar-opener],
  [data-sidebar-toggle],
  [data-sidebar-right-expand] {
    position: relative;
  }
  [data-sidebar-opener]::after,
  [data-sidebar-toggle]::after,
  [data-sidebar-right-expand]::after {
    content: '';
    position: absolute;
    inset: -8px;
  }
}
`;
      document.head.append(style);
      return style;
    }

    function findFrame() {
      const overlay = document.querySelector("[data-shell-overlay]");
      if (overlay !== null && overlay.parentElement !== null) {
        return overlay.parentElement;
      }
      return document.querySelector("[data-sidebar-drawer]");
    }

    function isLeftOpen() {
      const frame = findFrame();
      return frame !== null && !frame.hasAttribute("data-sidebar-collapsed");
    }

    function isNarrowViewport() {
      return window.innerWidth < NARROW_LAYOUT_MAX_WIDTH;
    }

    function getService(ctx, name) {
      if (typeof ctx.get === "function") {
        try {
          return ctx.get(name);
        } catch {
          return undefined;
        }
      }
      return undefined;
    }

    function isRightOpen(sidebar) {
      if (sidebar === undefined) return false;
      try {
        return sidebar.isExpanded() === true;
      } catch {
        return false;
      }
    }

    function openLeft(ctx) {
      const layout = getService(ctx, "layout") ?? ctx.layout;
      if (layout === undefined) return false;
      try {
        layout.toggleSidebar();
        return true;
      } catch {
        return false;
      }
    }

    function closeLeft(ctx) {
      if (!isLeftOpen()) return false;
      return openLeft(ctx);
    }

    function openRight(sidebar) {
      if (sidebar === undefined) return false;
      try {
        if (sidebar.mounted?.getSnapshot?.() === undefined) return false;
        if (sidebar.isExpanded()) return false;
        sidebar.toggleExpanded();
        return true;
      } catch {
        return false;
      }
    }

    function closeRight(sidebar) {
      if (sidebar === undefined) return false;
      try {
        if (!sidebar.isExpanded()) return false;
        sidebar.toggleExpanded();
        return true;
      } catch {
        return false;
      }
    }

    function findSessionPanelToggle() {
      for (const toggle of document.querySelectorAll(
        "[data-session-panel-toggle]",
      )) {
        if (toggle.getAttribute("aria-disabled") === "true") continue;
        return toggle;
      }
      return null;
    }

    /**
     * Snapshot the Session panel state at the start of a touch. Its overlay
     * closes on an outside pointerdown, which fires before touchstart, so
     * callers need this reading from before that pointerdown runs.
     */
    function sessionPanelStateAt(target) {
      const toggle = findSessionPanelToggle();
      const open = toggle !== null
        && toggle.getAttribute("aria-expanded") === "true";
      const panel = document.querySelector("[data-session-panel]");
      const overlay = open && panel !== null
        && panel.getAttribute("data-session-panel") === "overlay";
      const inside = target instanceof Element
        && target.closest(
          "[data-session-panel], [data-session-panel-toggle]",
        ) !== null;
      return { open, overlay, inside };
    }

    function toggleSessionPanelTo(open) {
      const toggle = findSessionPanelToggle();
      if (toggle === null) return false;
      const isOpen = toggle.getAttribute("aria-expanded") === "true";
      if (isOpen !== open) toggle.click();
      return true;
    }

    function performSwipe(ctx, direction, sessionPanelStart) {
      const sidebar = getService(ctx, "sidebarRight");
      const leftOpen = isLeftOpen();
      const rightOpen = isRightOpen(sidebar);

      // Finger moved right: left sidebar, or close the right surface first.
      if (direction > 0) {
        if (leftOpen) return false;
        if (sessionPanelStart.open) {
          // An overlay outside the press already closed on pointerdown; do
          // not click its toggle again and reopen it. Any other case closes
          // through the panel's own toggle.
          if (!(sessionPanelStart.overlay && !sessionPanelStart.inside)) {
            toggleSessionPanelTo(false);
          }
          return true;
        }
        if (rightOpen) return closeRight(sidebar);
        return openLeft(ctx);
      }

      // Finger moved left: the Session panel when present, otherwise the right
      // sidebar; close the left drawer first.
      if (leftOpen) return closeLeft(ctx);
      if (sessionPanelStart.open) return true;
      if (rightOpen) return false;
      if (toggleSessionPanelTo(true)) return true;
      return openRight(sidebar);
    }

    function modalBlocksGesture() {
      const overlays = document.querySelectorAll(OVERLAY_SELECTOR);
      if (overlays.length === 0) return false;
      // The open left drawer is itself a modal dialog; allow the closing swipe.
      const frame = findFrame();
      const drawer = frame === null
        ? null
        : frame.querySelector('[role="dialog"][aria-modal="true"]');
      for (const overlay of overlays) {
        if (overlay !== drawer) return true;
      }
      return false;
    }

    /**
     * Whether this touch belongs to a horizontally scrollable element that
     * can still move in the swipe's direction. Only checked once the gesture
     * is clearly horizontal. An outer scrollport with accidental 1px overflow
     * at its end does not block the gesture.
     */
    function swipeConflict(target, direction) {
      let node = target;
      while (node instanceof Element && node !== document.documentElement) {
        const style = getComputedStyle(node);
        if (style.touchAction === "none" || style.touchAction === "pan-x") {
          return true;
        }
        if (
          (style.overflowX === "auto" || style.overflowX === "scroll") &&
          node.scrollWidth > node.clientWidth + 1
        ) {
          const canScroll = direction < 0
            ? node.scrollLeft + node.clientWidth < node.scrollWidth - 1
            : node.scrollLeft > 0;
          if (canScroll) return true;
        }
        node = node.parentElement;
      }
      return false;
    }

    function isIgnoredTarget(target) {
      if (!(target instanceof Element)) return true;
      return target.closest(IGNORED_SELECTOR) !== null;
    }

    function touchById(list, id) {
      for (let index = 0; index < list.length; index += 1) {
        const touch = list[index];
        if (touch.identifier === id) return touch;
      }
      return undefined;
    }

    function composerRoot(target) {
      if (!(target instanceof Element)) return null;
      const root = target.closest(COMPOSER_INPUT_SELECTOR);
      if (root === null) return null;
      if (root.getAttribute("contenteditable") !== "true") return null;
      if (root.getAttribute("aria-disabled") === "true") return null;
      return root;
    }

    function isTouchFirstDevice() {
      return typeof window.matchMedia === "function"
        && window.matchMedia("(pointer: coarse)").matches;
    }

    function isTouchInputDevice() {
      if (isTouchFirstDevice()) return true;
      if (!isWebKitClipboard()) return false;
      return (window.navigator?.maxTouchPoints ?? 0) > 0;
    }

    /**
     * Make a plain Enter look like Shift+Enter to DSH's composer keymap and
     * Lexical, which both already route Shift+Enter to a line break. The
     * browser still performs its native contenteditable handling.
     */
    function turnEnterIntoLineBreak(event, root) {
      try {
        Object.defineProperty(event, "shiftKey", {
          configurable: true,
          value: true,
        });
        return;
      } catch {
        // Some event objects reject property overrides. Stop the submit side
        // and use Lexical's own beforeinput line break path instead.
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      try {
        root.dispatchEvent(new InputEvent("beforeinput", {
          inputType: "insertLineBreak",
          bubbles: true,
          cancelable: true,
        }));
      } catch {
        // Unsupported InputEvent: the prevented Enter remains a no-op.
      }
    }

    function composerEditor(root) {
      const editor = root.__lexicalEditor;
      if (editor === undefined || editor === null) return null;
      if (typeof editor.getEditorState !== "function") return null;
      if (typeof editor.update !== "function") return null;
      return editor;
    }

    function hasRangeSelection(editor) {
      const state = editor.getEditorState();
      const selection = state === null || state === undefined
        ? null
        : state._selection;
      return selection !== null
        && selection !== undefined
        && selection.anchor !== null
        && selection.anchor !== undefined;
    }

    function normalizePastedText(text) {
      return text
        .replace(REFERENCE_PLACEHOLDER_RE, "")
        .replace(/\r\n?/g, "\n");
    }

    function insertComposerText(root, text) {
      const clean = normalizePastedText(text);
      if (clean === "") return false;
      const editor = composerEditor(root);
      if (editor === null || !hasRangeSelection(editor)) return false;
      // Lexical's stored selection can lag the DOM after a tap or caret move.
      root.ownerDocument.dispatchEvent(new Event("selectionchange"));
      editor.update(() => {
        const state = editor.getEditorState();
        const selection = state === null || state === undefined
          ? null
          : state._selection;
        if (selection === null || selection === undefined) return;
        if (typeof selection.insertRawText === "function") {
          selection.insertRawText(clean);
        } else if (typeof selection.insertText === "function") {
          selection.insertText(clean);
        }
      }, { discrete: true, tag: "paste" });
      return true;
    }

    function clipboardHasFiles(transfer) {
      if (transfer === null || transfer === undefined) return false;
      const files = transfer.files;
      if (files !== undefined && files !== null && files.length > 0) return true;
      const items = transfer.items;
      if (items === undefined || items === null) return false;
      for (let index = 0; index < items.length; index += 1) {
        const item = items[index];
        if (item !== undefined && item.kind === "file") return true;
      }
      return false;
    }

    function isWebKitClipboard() {
      const navigator = window.navigator;
      if (navigator === undefined || navigator === null) return false;
      const userAgent = typeof navigator.userAgent === "string"
        ? navigator.userAgent
        : "";
      const ios = /iPhone|iPad|iPod/.test(userAgent)
        || (/Macintosh/.test(userAgent)
          && (navigator.maxTouchPoints ?? 0) > 1);
      return /AppleWebKit\//.test(userAgent)
        && (ios || navigator.vendor === "Apple Computer, Inc.")
        && !/(?:Chrome|Chromium|Edg|OPR|Firefox)\//.test(userAgent);
    }

    function joinClipboardTextItems(items) {
      return items.map((item, index) => {
        let text = item.replace(/\r\n?/g, "\n");
        if (index > 0) text = text.replace(/^\n+/, "");
        if (index < items.length - 1) text = text.replace(/\n+$/, "");
        return text;
      }).join("\n");
    }

    function readWebKitClipboardText() {
      const clipboard = window.navigator?.clipboard;
      if (clipboard === undefined || clipboard === null
        || typeof clipboard.read !== "function") return null;
      try {
        return clipboard.read().then(async (items) => {
          if (!Array.isArray(items)) return "";
          const texts = [];
          for (const item of items) {
            if (item === null || item === undefined) continue;
            const types = item.types ?? [];
            if (!types.includes("text/plain")) continue;
            const blob = await item.getType("text/plain");
            texts.push(await blob.text());
          }
          return texts.length === 0 ? "" : joinClipboardTextItems(texts);
        }).catch(() => "");
      } catch {
        return null;
      }
    }

    function install(ctx) {
      const style = installStyles();
      let current = null;
      let clickGuard = null;
      let moveAttached = false;
      let pointerSeen = false;
      let pointerBlocked = false;
      let pointerSessionPanel = { open: false, overlay: false, inside: false };
      let composingRoot = null;
      let composingUntil = 0;

      function clearClickGuard() {
        if (clickGuard === null) return;
        document.removeEventListener("click", clickGuard.block, true);
        clearTimeout(clickGuard.timer);
        clickGuard = null;
      }

      function guardNextClick() {
        clearClickGuard();
        const block = (event) => {
          event.preventDefault();
          event.stopPropagation();
          clearClickGuard();
        };
        const timer = setTimeout(clearClickGuard, 400);
        document.addEventListener("click", block, true);
        clickGuard = { block, timer };
      }

      function onCompositionStart(event) {
        const root = composerRoot(event.target);
        if (root !== null) composingRoot = root;
      }

      function onCompositionEnd(event) {
        const root = composerRoot(event.target);
        if (root !== null && root === composingRoot) {
          composingRoot = null;
          composingUntil = performance.now() + COMPOSITION_GRACE_MS;
        }
      }

      function onKeyDown(event) {
        if (event.key !== "Enter") return;
        if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.isComposing || event.keyCode === 229 || event.repeat) return;
        if (event.getModifierState("AltGraph")) return;
        if (!isTouchFirstDevice()) return;
        const root = composerRoot(event.target);
        if (root === null) return;
        if (root === composingRoot
          || root.hasAttribute("data-composer-composing")
          || performance.now() < composingUntil) return;
        const card = root.closest("[data-composer-card]");
        if (card !== null && card.querySelector(COMPOSER_MENU_SELECTOR) !== null) return;
        turnEnterIntoLineBreak(event, root);
      }

      function onPaste(event) {
        if (!isTouchInputDevice()) return;
        const transfer = event.clipboardData ?? null;
        if (transfer === null || clipboardHasFiles(transfer)) return;
        const root = composerRoot(event.target);
        if (root === null) return;
        const editor = composerEditor(root);
        if (editor === null || !hasRangeSelection(editor)) return;
        const syncText = transfer.getData("text/plain") ?? "";
        if (!isWebKitClipboard()) {
          if (!/[\r\n]/.test(syncText)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          insertComposerText(root, syncText);
          return;
        }
        const reading = readWebKitClipboardText();
        if (reading === null && syncText === "") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (reading === null) {
          insertComposerText(root, syncText);
          return;
        }
        reading.then((clipboardText) => {
          if (!root.isConnected || composerRoot(root) !== root) return;
          const text = clipboardText !== "" ? clipboardText : syncText;
          if (text !== "") insertComposerText(root, text);
        });
      }

      function onBeforeInput(event) {
        if (event.isComposing || !event.cancelable) return;
        if (event.inputType !== "insertText"
          && event.inputType !== "insertFromPaste"
          && event.inputType !== "insertFromPasteAsQuotation") return;
        if (!isTouchInputDevice()) return;
        let text = event.data ?? "";
        if (event.inputType !== "insertText") {
          const transfer = event.dataTransfer ?? null;
          if (clipboardHasFiles(transfer)) return;
          text = transfer?.getData?.("text/plain") ?? text;
        }
        if (!/[\r\n]/.test(text)) return;
        const root = composerRoot(event.target);
        if (root === null) return;
        const editor = composerEditor(root);
        if (editor === null || !hasRangeSelection(editor)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        insertComposerText(root, text);
      }

      function attachMove() {
        if (moveAttached) return;
        moveAttached = true;
        document.addEventListener("touchmove", onTouchMove, {
          capture: true,
          passive: false,
        });
      }

      function detachMove() {
        if (!moveAttached) return;
        moveAttached = false;
        document.removeEventListener("touchmove", onTouchMove, true);
      }

      function finishCurrent() {
        current = null;
        detachMove();
      }

      // Menus dismiss on the outside pointerdown, which can run before the
      // matching touchstart. Snapshot the blocking state first so a swipe that
      // only dismisses a menu does not also toggle a panel.
      function onPointerDown(event) {
        if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
        pointerSeen = true;
        pointerBlocked = modalBlocksGesture();
        pointerSessionPanel = sessionPanelStateAt(event.target);
      }

      function onTouchStart(event) {
        finishCurrent();
        let sessionPanelStart;
        if (pointerSeen) {
          pointerSeen = false;
          const blocked = pointerBlocked;
          pointerBlocked = false;
          if (blocked) return;
          sessionPanelStart = pointerSessionPanel;
        } else if (modalBlocksGesture()) {
          return;
        } else {
          sessionPanelStart = sessionPanelStateAt(event.target);
        }
        if (event.touches.length !== 1) return;
        if (!isNarrowViewport()) return;
        if (isIgnoredTarget(event.target)) return;

        const touch = event.touches[0];
        current = {
          id: touch.identifier,
          startX: touch.clientX,
          startY: touch.clientY,
          x: touch.clientX,
          y: touch.clientY,
          startedAt: event.timeStamp,
          moved: false,
          locked: false,
          target: event.target,
          sessionPanelStart,
        };
        attachMove();
      }

      function onTouchMove(event) {
        if (current === null) return;
        if (event.touches.length !== 1) {
          finishCurrent();
          return;
        }
        const touch = touchById(event.touches, current.id);
        if (touch === undefined) return;
        current.x = touch.clientX;
        current.y = touch.clientY;

        const dx = current.x - current.startX;
        const dy = current.y - current.startY;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);

        if (current.locked) {
          if (event.cancelable) event.preventDefault();
          return;
        }
        if (!current.moved && (absX > 3 || absY > 3)) {
          if (event.timeStamp - current.startedAt > LONG_PRESS_MS) {
            finishCurrent();
            return;
          }
          current.moved = true;
        }
        if (absX < HORIZONTAL_SLOP || absX <= absY * 1.15) {
          if (absY > 12 && absY > absX * 1.2) finishCurrent();
          return;
        }
        const selection = window.getSelection();
        if (selection !== null && !selection.isCollapsed) {
          finishCurrent();
          return;
        }
        if (swipeConflict(current.target, Math.sign(dx))) {
          finishCurrent();
          return;
        }
        current.locked = true;
        if (event.cancelable) event.preventDefault();
      }

      function onTouchEnd(event) {
        if (current === null) return;
        const touch = touchById(event.changedTouches, current.id);
        if (touch === undefined) return;
        if (event.touches.length > 0) {
          finishCurrent();
          return;
        }
        const state = current;
        const endX = touch.clientX === 0 ? state.x : touch.clientX;
        const endY = touch.clientY === 0 ? state.y : touch.clientY;
        finishCurrent();
        if (!state.locked) return;

        const dx = endX - state.startX;
        const dy = endY - state.startY;
        const absX = Math.abs(dx);
        const elapsed = event.timeStamp - state.startedAt;
        const threshold = Math.min(60, Math.max(42, window.innerWidth * 0.12));
        const quickFlick = elapsed <= QUICK_FLICK_MS && absX >= QUICK_FLICK_DISTANCE;
        if (absX < threshold && !quickFlick) return;
        if (Math.abs(dy) > absX * 1.2) return;
        if (performSwipe(ctx, Math.sign(dx), state.sessionPanelStart)) {
          guardNextClick();
        }
      }

      function onTouchCancel() {
        finishCurrent();
      }

      function onBlur() {
        finishCurrent();
      }

      document.addEventListener("pointerdown", onPointerDown, {
        capture: true,
        passive: true,
      });
      document.addEventListener("keydown", onKeyDown, true);
      document.addEventListener("paste", onPaste, true);
      document.addEventListener("beforeinput", onBeforeInput, true);
      document.addEventListener("compositionstart", onCompositionStart, true);
      document.addEventListener("compositionend", onCompositionEnd, true);
      document.addEventListener("touchstart", onTouchStart, {
        capture: true,
        passive: true,
      });
      document.addEventListener("touchend", onTouchEnd, {
        capture: true,
        passive: true,
      });
      document.addEventListener("touchcancel", onTouchCancel, {
        capture: true,
        passive: true,
      });
      window.addEventListener("blur", onBlur);

      return () => {
        document.removeEventListener("pointerdown", onPointerDown, true);
        document.removeEventListener("keydown", onKeyDown, true);
        document.removeEventListener("paste", onPaste, true);
        document.removeEventListener("beforeinput", onBeforeInput, true);
        document.removeEventListener("compositionstart", onCompositionStart, true);
        document.removeEventListener("compositionend", onCompositionEnd, true);
        document.removeEventListener("touchstart", onTouchStart, true);
        document.removeEventListener("touchend", onTouchEnd, true);
        document.removeEventListener("touchcancel", onTouchCancel, true);
        window.removeEventListener("blur", onBlur);
        finishCurrent();
        clearClickGuard();
        style.remove();
      };
    }

    function apply(ctx) {
      if (typeof document === "undefined" || typeof window === "undefined") {
        return;
      }
      ctx.effect(() => install(ctx), MODULE_ID + ": gestures");
    }

    exports.name = MODULE_ID;
    exports.inject = ["layout"];
    exports.apply = apply;
    return module.exports;
  },
});
