import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FiAlertTriangle,
  FiCopy,
  FiCornerUpLeft,
  FiEdit2,
  FiMoreVertical,
  FiStar,
  FiTrash2,
  FiX,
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
  open,
  onOpenChange,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [placement, setPlacement] = useState("below");
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  // Measure once when the menu opens. It stays attached to its message;
  // scrolling closes it instead of continuously repositioning it.
  useLayoutEffect(() => {
    if (!open) return;

    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;

    const scrollArea = trigger.closest(".aetherion-messages-scroll");
    const bounds = scrollArea?.getBoundingClientRect();
    const triggerRect = trigger.getBoundingClientRect();
    const boundaryTop = bounds?.top ?? 8;
    const boundaryBottom = bounds?.bottom ?? window.innerHeight - 8;
    const spaceAbove = Math.max(0, triggerRect.top - boundaryTop - 12);
    const spaceBelow = Math.max(0, boundaryBottom - triggerRect.bottom - 12);
    const requiredHeight = Math.min(menu.scrollHeight, 420);

    setPlacement(
      spaceBelow >= requiredHeight || spaceBelow >= spaceAbove
        ? "below"
        : "above",
    );
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") onOpenChange(false);
    };

    const handleOutsidePointerDown = (event) => {
      if (rootRef.current?.contains(event.target)) return;
      onOpenChange(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handleOutsidePointerDown, true);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!confirmDelete) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setConfirmDelete(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDelete]);

  const closeMenu = () => onOpenChange(false);

  const choose = (callback) => {
    closeMenu();
    callback?.();
  };

  const requestDelete = () => {
    closeMenu();
    setConfirmDelete(true);
  };

  const confirmDeleteFor = (scope) => {
    setConfirmDelete(false);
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
    "group flex w-full items-center gap-1.5 rounded-lg px-1.5 py-2.5 text-left text-[10px] font-medium text-[var(--home-text)] transition duration-150 hover:bg-[var(--home-hover)] active:scale-[0.99]";
  const iconClass =
    "flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--home-raised)] text-[var(--home-muted)] transition-colors group-hover:text-[var(--home-text)]";
  const toolbarVisibility = open
    ? "pointer-events-auto opacity-100"
    : "pointer-events-none opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100";

  return (
    <>
      <div ref={rootRef} className="relative flex shrink-0 items-center gap-1">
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

        {open && (
          <div
            ref={menuRef}
            role="menu"
            aria-label="Message actions"
            className={
              "scrollbar-aetherion-light absolute z-[120] w-36 max-w-[calc(100vw-24px)] max-h-[min(70dvh,420px)] overflow-y-auto rounded-xl border border-[var(--home-border)] bg-[var(--home-surface)] p-2 shadow-[0_16px_44px_rgba(20,25,20,0.22)] " +
              (isMyMessage ? "right-0" : "left-0") + " " +
              (placement === "above" ? "bottom-full mb-2" : "top-full mt-2")
            }
          >
            <div className="space-y-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => choose(onStar)}
                className={menuItemClass}
              >
                <span className={iconClass}><FiStar className={message.starred ? "fill-current text-[#d8f45a]" : ""} /></span>
                <span>{message.starred ? "Unstar message" : "Star message"}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={requestDelete}
                className="group flex w-full items-center gap-1.5 rounded-lg px-1.5 py-2.5 text-left text-[10px] font-semibold text-red-600 transition duration-150 hover:bg-red-500/[0.07] active:scale-[0.99]"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-500/10 text-red-600">
                  <FiTrash2 />
                </span>
                <span>Delete message</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => choose(onReply)}
                className={menuItemClass}
              >
                <span className={iconClass}><FiCornerUpLeft /></span>
                <span>Reply</span>
              </button>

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
          </div>
        )}
      </div>

      {confirmDelete &&
        createPortal(
          <div
            className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setConfirmDelete(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-message-title"
              className="w-full max-w-sm rounded-2xl border border-[var(--home-border)] bg-[var(--home-surface)] p-4 shadow-2xl"
            >
              <div className="mb-4 flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-600">
                  <FiAlertTriangle />
                </span>
                <div className="min-w-0 flex-1">
                  <h2
                    id="delete-message-title"
                    className="text-base font-semibold text-[var(--home-text)]"
                  >
                    Delete message?
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--home-muted)]">
                    Choose whether to remove this message just for you or for everyone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  aria-label="Close delete confirmation"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--home-muted)] transition hover:bg-[var(--home-hover)] hover:text-[var(--home-text)]"
                >
                  <FiX />
                </button>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => confirmDeleteFor("me")}
                  className="flex w-full items-center gap-3 rounded-xl border border-[var(--home-border)] px-3 py-3 text-left transition hover:bg-[var(--home-hover)] active:scale-[0.99]"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--home-raised)] text-[var(--home-muted)]">
                    <FiTrash2 />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[var(--home-text)]">
                      Delete for me
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--home-muted)]">
                      Remove it from your chat only
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => confirmDeleteFor("everyone")}
                  disabled={!isMyMessage}
                  title={!isMyMessage ? "Only the sender can delete for everyone" : undefined}
                  className="flex w-full items-center gap-3 rounded-xl border border-red-500/20 px-3 py-3 text-left transition hover:bg-red-500/[0.07] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-500/10 text-red-600">
                      <FiTrash2 />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-red-600">
                        Delete for everyone
                      </span>
                      <span className="mt-0.5 block text-xs text-[var(--home-muted)]">
                        {isMyMessage ? "Remove it from the conversation" : "Only the sender can do this"}
                      </span>
                    </span>
                  </button>
              </div>

              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="mt-3 w-full rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--home-muted)] transition hover:bg-[var(--home-hover)] hover:text-[var(--home-text)]"
              >
                Cancel
              </button>
            </div>
          </div>,
          document.querySelector(".aetherion-home") || document.body,
        )}
    </>
  );
};

export default MessageActions;
