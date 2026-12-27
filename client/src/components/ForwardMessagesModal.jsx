import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  FiCheck,
  FiSearch,
  FiSend,
  FiUsers,
  FiX,
} from "react-icons/fi";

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

  const selectedUsers = useMemo(
    () =>
      selectedUserIds
        .map((id) => users.find((person) => String(person?._id) === id))
        .filter(Boolean),
    [users, selectedUserIds],
  );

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
      className="aetherion-home fixed inset-0 z-[2147483000] flex h-[100dvh] w-screen items-stretch justify-center overflow-hidden sm:items-center sm:p-6"
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100dvh",
        minHeight: "100dvh",
        zIndex: 2147483000,
        color: "var(--home-text)",
        isolation: "isolate",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Forward messages"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSending) onClose?.();
      }}
    >
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[5px]"
        aria-hidden="true"
      />

      <section
        className="relative flex h-full w-full flex-col overflow-hidden border-[var(--home-border)] bg-[var(--home-canvas)] shadow-2xl sm:h-auto sm:max-h-[min(820px,calc(100dvh-48px))] sm:max-w-[560px] sm:rounded-2xl sm:border"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-[var(--home-border)] px-5 py-4 sm:px-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--home-raised)] text-[var(--home-text)]">
            <FiSend className="text-lg" />
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold tracking-tight">Forward messages</h2>
            <p className="mt-0.5 text-xs text-[var(--home-muted)]">
              {messageCount} {messageCount === 1 ? "message" : "messages"} selected
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (searchOpen) {
                setSearchOpen(false);
                setSearchKey("");
              } else {
                onClose?.();
              }
            }}
            disabled={isSending}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--home-muted)] transition hover:bg-[var(--home-hover)] hover:text-[var(--home-text)] disabled:opacity-40"
            aria-label={searchOpen ? "Close search" : "Close"}
            title={searchOpen ? "Close search" : "Close"}
          >
            <FiX className="text-lg" />
          </button>
        </header>

        <div className="shrink-0 px-5 pb-3 pt-4 sm:px-6">
          <div className="flex h-11 items-center gap-3 rounded-xl border border-[var(--home-border)] bg-[var(--home-raised)] px-3.5 transition focus-within:border-[var(--home-text)]/40">
            <FiSearch className="shrink-0 text-[var(--home-muted)]" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchKey}
              onChange={(event) => setSearchKey(event.target.value)}
              onFocus={() => setSearchOpen(true)}
              placeholder="Search people"
              aria-label="Search people"
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-[var(--home-text)] outline-none placeholder:text-[var(--home-muted)]"
            />
            {searchKey && (
              <button
                type="button"
                onClick={() => setSearchKey("")}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--home-muted)] hover:bg-[var(--home-hover)]"
                aria-label="Clear search"
              >
                <FiX className="text-sm" />
              </button>
            )}
          </div>

          {selectedUsers.length > 0 && (
            <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-0.5">
              <span className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-[var(--home-muted)]">
                To
              </span>
              {selectedUsers.map((person) => {
                const id = String(person._id);
                const name =
                  `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
                  "User";
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleRecipient(id)}
                    disabled={isSending}
                    className="inline-flex max-w-[170px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--home-border)] bg-[var(--home-raised)] py-1 pl-2.5 pr-2 text-xs text-[var(--home-text)] transition hover:bg-[var(--home-hover)]"
                    title={`Remove ${name}`}
                  >
                    <span className="truncate">{name}</span>
                    <FiX className="shrink-0 text-[var(--home-muted)]" />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-1 sm:px-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--home-muted)]">
              Contacts
            </p>
            <p className="text-[11px] tabular-nums text-[var(--home-muted)]">
              {selectedUserIds.length} of 5 selected
            </p>
          </div>

          <main className="scrollbar-aetherion-light min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 sm:px-4">
            {visibleUsers.length ? (
              <div className="space-y-1">
                {visibleUsers.map((person) => {
                  const id = String(person._id);
                  const selected = selectedUserIds.includes(id);
                  const fullName =
                    `${person.firstName || ""} ${person.lastName || ""}`.trim() ||
                    "Aetherion user";
                  const initials =
                    `${person.firstName?.[0] || ""}${person.lastName?.[0] || ""}`.toUpperCase();
                  const disabled =
                    isSending || (!selected && selectedUserIds.length >= 5);

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleRecipient(id)}
                      disabled={disabled}
                      aria-pressed={selected}
                      className={`group flex min-h-[68px] w-full items-center gap-3 rounded-xl px-3 text-left transition duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${
                        selected
                          ? "bg-[var(--home-hover)]"
                          : "hover:bg-[var(--home-hover)]"
                      }`}
                    >
                      <Avatar
                        profilePic={person.profilePic}
                        initials={initials}
                        alt={fullName}
                        decoration={person.avatarDecoration}
                        size="md"
                        avatarClassName="bg-[#E5E5E5] text-[#242424] font-semibold"
                      />

                      <span className="min-w-0 flex-1 py-2">
                        <span className="block truncate text-[13px] font-medium text-[var(--home-text)]">
                          {fullName}
                        </span>
                        {person.email && (
                          <span className="mt-0.5 block truncate text-xs text-[var(--home-muted)]">
                            {person.email}
                          </span>
                        )}
                      </span>

                      <span
                        className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border transition-all ${
                          selected
                            ? "border-[var(--home-text)] bg-[var(--home-text)] text-[var(--home-canvas)]"
                            : "border-[var(--home-border)] text-transparent group-hover:border-[var(--home-muted)]"
                        }`}
                      >
                        {selected ? <FiCheck className="text-[13px]" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex min-h-[240px] flex-col items-center justify-center px-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--home-border)] bg-[var(--home-raised)] text-[var(--home-muted)]">
                  {searchKey.trim() ? (
                    <FiSearch className="text-lg" />
                  ) : (
                    <FiUsers className="text-lg" />
                  )}
                </div>
                <p className="mt-4 text-sm font-semibold">
                  {searchKey.trim() ? "No people found" : "No contacts yet"}
                </p>
                <p className="mt-1 max-w-[240px] text-xs leading-5 text-[var(--home-muted)]">
                  {searchKey.trim()
                    ? "Try searching with a different name."
                    : "There are no other Aetherion users to forward to."}
                </p>
              </div>
            )}
          </main>
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--home-border)] bg-[var(--home-canvas)] px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3.5 sm:px-6 sm:pb-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--home-text)]">
              {selectedUserIds.length
                ? `${selectedUserIds.length} recipient${selectedUserIds.length === 1 ? "" : "s"}`
                : "Choose recipients"}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--home-muted)]">
              Up to 5 people
            </p>
          </div>

          <button
            type="button"
            onClick={handleSend}
            disabled={!selectedUserIds.length || isSending}
            className="inline-flex h-11 min-w-[132px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--home-text)] px-5 text-sm font-semibold text-[var(--home-canvas)] shadow-sm transition hover:opacity-85 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-30"
            aria-label={isSending ? "Forwarding messages" : `Forward to ${selectedUserIds.length} people`}
          >
            <FiSend className="text-sm" />
            {isSending ? "Forwarding..." : "Forward"}
            {selectedUserIds.length > 0 && (
              <span className="ml-0.5 rounded-md bg-[var(--home-canvas)]/15 px-1.5 py-0.5 text-[11px] tabular-nums">
                {selectedUserIds.length}
              </span>
            )}
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
};

export default ForwardMessagesModal;
