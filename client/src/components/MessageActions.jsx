import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FiCopy,
  FiCheckSquare,
  FiCornerUpLeft,
  FiEdit2,
  FiMoreVertical,
  FiShare2,
  FiStar,
  FiTrash2,
} from "react-icons/fi";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉"];

const MessageActions = ({
  message,
  isMyMessage,
  canEdit,
  canReact,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onStar,
  onSelectMessages,
  onForward,
  open,
  onOpenChange,
}) => {
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) return undefined;

    const updateMenuPosition = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const triggerRect = trigger.getBoundingClientRect();
      const margin = 12;
      const gap = 8;
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const spaceAbove = Math.max(0, triggerRect.top - margin - gap);
      const spaceBelow = Math.max(0, viewportHeight - triggerRect.bottom - margin - gap);
      const naturalHeight = menu.scrollHeight;
      const placeBelow =
        spaceBelow >= naturalHeight ||
        (spaceBelow >= spaceAbove && spaceBelow > 160);
      const availableHeight = placeBelow ? spaceBelow : spaceAbove;
      const maxHeight = Math.max(80, Math.min(naturalHeight, availableHeight));

      const menuWidth = menu.getBoundingClientRect().width || 160;
      const preferredLeft = isMyMessage
        ? triggerRect.right - menuWidth
        : triggerRect.left;
      const left = Math.max(
        margin,
        Math.min(preferredLeft, viewportWidth - menuWidth - margin),
      );
      const top = placeBelow
        ? triggerRect.bottom + gap
        : triggerRect.top - gap - maxHeight;

      // The portal is attached to document.body to escape chat scroll clipping.
      // Copy the active Home theme variables onto it so its original opaque
      // surface, text, icons, borders and hover states remain theme-aware.
      const themeRoot = trigger.closest(".aetherion-home") || document.documentElement;
      const theme = window.getComputedStyle(themeRoot);
      for (const variable of [
        "--home-surface",
        "--home-raised",
        "--home-hover",
        "--home-border",
        "--home-text",
        "--home-muted",
      ]) {
        const value = theme.getPropertyValue(variable).trim();
        if (value) menu.style.setProperty(variable, value);
      }

      menu.style.position = "fixed";
      menu.style.top = `${Math.max(margin, Math.min(top, viewportHeight - margin - maxHeight))}px`;
      menu.style.left = `${left}px`;
      menu.style.width = "160px";
      menu.style.maxHeight = `${maxHeight}px`;
      menu.style.overflowY = naturalHeight > maxHeight ? "auto" : "visible";
      menu.style.boxSizing = "border-box";
      menu.style.zIndex = "2147483647";
      menu.style.isolation = "isolate";
      menu.style.backgroundColor = "var(--home-surface, #202220)";
      menu.style.color = "var(--home-text, #e9e9e3)";
      menu.style.borderColor = "var(--home-border, #343733)";
      menu.style.visibility = "visible";
    };

    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);

    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, isMyMessage]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onOpenChange(false);
    };

    const handleOutsidePointerDown = (event) => {
      if (rootRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      onOpenChange(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
    };
  }, [open, onOpenChange]);

  const closeMenu = () => onOpenChange(false);
  const choose = (callback) => {
    closeMenu();
    callback?.();
  };
  const deleteMessage = (scope) => {
    closeMenu();
    onDelete?.(scope);
  };

  const copyMessage = async () => {
    if (message.text && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(message.text);
      } catch {
        // Clipboard access can be unavailable outside a secure context.
      }
    }
    closeMenu();
  };

  const menuItemClass =
    "group flex w-full items-center gap-1.5 rounded-lg px-1.5 py-2 text-left text-[10px] font-medium text-[var(--home-text)] transition duration-150 hover:bg-[var(--home-hover)] active:scale-[0.99]";
  const iconClass =
    "flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--home-raised)] text-[var(--home-muted)] transition-colors group-hover:text-[var(--home-text)]";
  const toolbarVisibility = open
    ? "pointer-events-auto opacity-100"
    : "pointer-events-none opacity-0 md:group-hover/message:pointer-events-auto md:group-hover/message:opacity-100";

  return (
    <div ref={rootRef} data-message-action-controls className="relative flex shrink-0 items-center gap-1">
      <div
        className={
          "flex items-center gap-0.5 rounded-full border border-[var(--home-border)] bg-[var(--home-surface)] p-1 shadow-lg transition-opacity duration-150 " +
          (isMyMessage ? "flex-row" : "flex-row-reverse") + " " +
          toolbarVisibility
        }
      >
        {canReact &&
          QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => choose(() => onReact?.(emoji))}
              aria-label={"React with " + emoji}
              title={"React with " + emoji}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base transition hover:-translate-y-0.5 hover:bg-[var(--home-hover)] active:scale-90"
            >
              {emoji}
            </button>
          ))}

        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            if (open) closeMenu();
            else onOpenChange(true);
          }}
          aria-label="More message actions"
          aria-expanded={open}
          aria-haspopup="menu"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--home-muted)] transition hover:bg-[var(--home-hover)] hover:text-[var(--home-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#879b82]"
        >
          <FiMoreVertical className="text-base" />
        </button>
      </div>

      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="Message actions"
          style={{ position: "fixed", top: 0, left: 0, visibility: "hidden" }}
          className="scrollbar-aetherion-light fixed z-[2147483647] w-40 max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-[var(--home-border)] bg-[var(--home-surface)] p-2 shadow-[0_16px_44px_rgba(20,25,20,0.22)]"
        >
          <div className="space-y-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => choose(onSelectMessages)}
              className={menuItemClass}
            >
              <span className={iconClass}><FiCheckSquare /></span>
              <span>Select messages</span>
            </button>

            <div className="my-1 border-t border-[var(--home-border)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => choose(onForward)}
              className={menuItemClass}
            >
              <span className={iconClass}><FiShare2 /></span>
              <span>Forward message</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => choose(onStar)}
              className={menuItemClass}
            >
              <span className={iconClass}>
                <FiStar className={message.starred ? "fill-current text-[var(--home-text)]" : ""} />
              </span>
              <span>{message.starred ? "Unstar message" : "Star message"}</span>
            </button>

            <div className="my-1 border-t border-[var(--home-border)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => deleteMessage("me")}
              className="group flex w-full items-center gap-1.5 rounded-lg px-1.5 py-2 text-left text-[10px] font-semibold text-red-600 transition duration-150 hover:bg-red-500/[0.07] active:scale-[0.99]"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-500/10 text-red-600">
                <FiTrash2 />
              </span>
              <span>Delete for me</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => deleteMessage("everyone")}
              disabled={!isMyMessage}
              title={!isMyMessage ? "Only the sender can delete for everyone" : undefined}
              className="group flex w-full items-center gap-1.5 rounded-lg px-1.5 py-2 text-left text-[10px] font-semibold text-red-600 transition duration-150 hover:bg-red-500/[0.07] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-500/10 text-red-600">
                <FiTrash2 />
              </span>
              <span>Delete for everyone</span>
            </button>

            {!message.deletedForEveryone && (
              <>
                <div className="my-1 border-t border-[var(--home-border)]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => choose(onReply)}
                  className={menuItemClass}
                >
                  <span className={iconClass}><FiCornerUpLeft /></span>
                  <span>Reply</span>
                </button>
              </>
            )}

            {message.type !== "audio" && (
              <button
                type="button"
                role="menuitem"
                onClick={copyMessage}
                disabled={!message.text}
                className={menuItemClass + " disabled:cursor-not-allowed disabled:opacity-40"}
              >
                <span className={iconClass}><FiCopy /></span>
                <span>Copy text</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                role="menuitem"
                onClick={() => choose(onEdit)}
                className={menuItemClass}
              >
                <span className={iconClass}><FiEdit2 /></span>
                <span>Edit message</span>
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default MessageActions;
