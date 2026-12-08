import React, { useState } from "react";
import { useSelector } from "react-redux";

import Search from "./Search.jsx";
import UserList from "./UserList.jsx";
import EmptyChatState from "./EmptyChatState.jsx";

const Sidebar = ({
  socket,
  searchInputRef,
  highlightSearch,
  onFindSomeone,
}) => {
  const [searchKey, setSearchKey] = useState("");

  const { allChats } = useSelector((state) => state.userReducer);

  const hasNoChats = Array.isArray(allChats) && allChats.length === 0;
  const isSearching = searchKey.trim().length > 0;

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden">
      {/* SIDEBAR HEADING */}
      <div className="aetherion-sidebar-heading flex shrink-0 items-center justify-between px-4 pb-3 pt-3 sm:px-5 sm:pt-4">
        <div>
          <h1 className="text-[17px] font-semibold tracking-[-0.035em] text-[var(--home-text)]">Messages</h1>
          <p className="mt-0.5 text-[11px] text-[var(--home-muted)]">Your conversations</p>
        </div>
        <span className="aetherion-chat-count rounded-full border border-[var(--home-border)] bg-[var(--home-raised)] px-2.5 py-1 text-[10px] font-semibold tabular-nums text-[var(--home-muted)]">{allChats?.length || 0}</span>
      </div>

      {/* SEARCH */}
      <div className="shrink-0 px-3 sm:px-4">
        <Search
          searchKey={searchKey}
          setSearchKey={setSearchKey}
          searchInputRef={searchInputRef}
          highlightSearch={highlightSearch}
        />
      </div>

      {/* MOBILE EMPTY STATE */}
      {hasNoChats && !isSearching && (
        <div className="min-h-0 flex-1 md:hidden">
          <EmptyChatState onFindSomeone={onFindSomeone} />
        </div>
      )}

      {/* USER LIST */}
      <div
        className={`scrollbar-aetherion-light min-h-0 flex-1 overflow-y-auto ${hasNoChats && !isSearching ? "hidden md:block" : "block"
          }`}
      >
        <UserList searchKey={searchKey} socket={socket} />
      </div>
    </div>
  );
};

export default Sidebar;