import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiArrowLeft, FiCheck, FiSearch, FiSend, FiX } from "react-icons/fi";

import Avatar from "./Avatar.jsx";

const ForwardMessagesModal = ({
  isOpen,
  users = [],
  currentUserId,
  messageCount = 0,
  isSending = false,
  onClose,
  onSend,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKey, setSearchKey] = useState("");
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const searchInputRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const isSendingRef = useRef(isSending);

  onCloseRef.current = onClose;
  isSendingRef.current = isSending;

  useEffect(() => {
    if (!isOpen) {
      setSearchOpen(false);
      setSearchKey("");
      setSelectedUserIds([]);
      return undefined;
    }

    const previousBodyOverflow = document.body.style.overflow;
    const previousDocumentOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !isSendingRef.current) {
        onCloseRef.current?.();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousDocumentOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const visibleUsers = useMemo(() => {
    const query = searchKey.trim().toLowerCase();

    return (users || [])
      .filter(
        (person) =>
          person?._id && String(person._id) !== String(currentUserId),
      )
      .filter((person) => {
        if (!query) return true;

        const firstName = String(person.firstName || "").toLowerCase();
        const lastName = String(person.lastName || "").toLowerCase();
        const fullName = `${firstName} ${lastName}`.trim();

        return (
          firstName.includes(query) ||
          lastName.includes(query) ||
          fullName.includes(query)
        );
      })
      .sort((first, second) =>
        `${first.firstName || ""} ${first.lastName || ""}`.trim().localeCompare(
          `${second.firstName || ""} ${second.lastName || ""}`.trim(),
          undefined,
          { sensitivity: "base" },
        ),
      );
  }, [users, currentUserId, searchKey]);

  if (!isOpen) return null;

  const toggleRecipient = (recipientId) => {
    const id = String(recipientId);

    setSelectedUserIds((previous) => {
      if (previous.includes(id)) {
        return previous.filter((item) => item !== id);
      }

      if (previous.length >= 5) return previous;
      return [...previous, id];
    });
  };

  const handleSend = async () => {
    if (!selectedUserIds.length || isSending) return;

    const result = await onSend?.(selectedUserIds);
    if (result !== false) onClose?.();
  };

  return createPortal(
    <div
      className="aetherion-home fixed inset-0 z-[2147483000] flex h-[100dvh] w-screen flex-col overflow-hidden"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100dvh",
        minHeight: "100dvh",
        zIndex: 2147483000,
        backgroundColor: "var(--home-canvas)",
        color: "var(--home-text)",
        isolation: "isolate",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Forward messages"
    >
      <header className="flex min-h-[72px] shrink-0 items-center gap-3 border-b border-[var(--home-border)] px-4 sm:px-7">
        <button
          type="button"
          onClick={onClose}
          disabled={isSending}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40"
          aria-label="Back"
          title="Back"
        >
          <FiArrowLeft className="text-xl" />
        </button>

        {searchOpen ? (
          <input
            ref={searchInputRef}
            type="search"
            value={searchKey}
            onChange={(event) => setSearchKey(event.target.value)}
            placeholder="Search people..."
            aria-label="Search people"
            className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--home-border)] bg-[var(--home-raised)] px-3 text-sm text-[var(--home-text)] outline-none placeholder:text-[var(--home-muted)] focus:border-[#879b82]"
          />
        ) : (
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold">Forward to</h2>
            <p className="mt-0.5 text-xs text-[var(--home-muted)]">
              {messageCount} {messageCount === 1 ? "message" : "messages"}
            </p>
          </div>
        )}

        {searchOpen && searchKey && (
          <button
            type="button"
            onClick={() => setSearchKey("")}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--home-muted)] hover:bg-[var(--home-hover)]"
            aria-label="Clear search"
          >
            <FiX />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (searchOpen) {
              setSearchKey("");
              setSearchOpen(false);
            } else {
              setSearchOpen(true);
            }
          }}
          disabled={isSending}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40"
          aria-label={searchOpen ? "Close search" : "Search people"}
          title={searchOpen ? "Close search" : "Search"}
        >
          {searchOpen ? <FiX className="text-lg" /> : <FiSearch className="text-lg" />}
        </button>

        <button
          type="button"
          onClick={handleSend}
          disabled={!selectedUserIds.length || isSending}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--home-text)] text-[var(--home-canvas)] shadow-sm transition hover:opacity-85 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
          aria-label={isSending ? "Forwarding messages" : `Forward to ${selectedUserIds.length} people`}
          title="Forward"
        >
          <FiSend className="ml-0.5 text-lg" />
        </button>
      </header>

      <main className="scrollbar-aetherion-light min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3 sm:px-7">
        {visibleUsers.length ? (
          <div className="mx-auto w-full max-w-4xl">
            {visibleUsers.map((person) => {
              const id = String(person._id);
              const selected = selectedUserIds.includes(id);
              const fullName =
                `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
                "Aetherion user";
              const initials =
                `${person.firstName?.[0] || ""}${person.lastName?.[0] || ""}`.toUpperCase();

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => toggleRecipient(id)}
                  disabled={
                    isSending ||
                    (!selected && selectedUserIds.length >= 5)
                  }
                  aria-pressed={selected}
                  className="flex min-h-[76px] w-full items-center gap-3 rounded-xl px-3 text-left transition hover:bg-[var(--home-hover)] disabled:cursor-not-allowed disabled:opacity-45 sm:px-4"
                >
                  <Avatar
                    profilePic={person.profilePic}
                    initials={initials}
                    alt={fullName}
                    decoration={person.avatarDecoration}
                    size="md"
                    avatarClassName="bg-[#E5E5E5] text-[#242424] font-semibold"
                  />

                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {fullName}
                    </span>
                    {person.email && (
                      <span className="mt-0.5 block truncate text-xs text-[var(--home-muted)]">
                        {person.email}
                      </span>
                    )}
                  </span>

                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                      selected
                        ? "border-[#879b82] bg-[#879b82] text-white"
                        : "border-[var(--home-border)] text-transparent"
                    }`}
                  >
                    {selected ? <FiCheck className="text-sm" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[var(--home-border)] bg-[var(--home-raised)] text-[var(--home-muted)]">
              <FiSearch className="text-xl" />
            </div>
            <p className="mt-4 text-sm font-semibold">
              {searchKey.trim() ? "No users found" : "No users available"}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-5 text-[var(--home-muted)]">
              {searchKey.trim()
                ? "Try another name."
                : "There are no other Aetherion users to forward to."}
            </p>
          </div>
        )}
      </main>

      <footer className="flex min-h-[64px] shrink-0 items-center justify-between border-t border-[var(--home-border)] px-4 pb-[max(10px,env(safe-area-inset-bottom))] pt-2 sm:px-7">
        <span className="text-xs font-medium text-[var(--home-muted)]">
          {selectedUserIds.length}/5 selected
        </span>
        <span className="text-xs text-[var(--home-muted)]">
          {selectedUserIds.length >= 5 ? "Recipient limit reached" : "Select up to 5 people"}
        </span>
      </footer>
    </div>,
    document.body,
  );
};

export default ForwardMessagesModal;
