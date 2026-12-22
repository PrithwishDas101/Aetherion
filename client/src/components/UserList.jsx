import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  IoCheckmark,
  IoCheckmarkDone,
  IoImageOutline,
  IoMicOutline,
  IoSearch,
  IoVideocamOutline,
  IoDocumentTextOutline,
  IoStatsChartOutline,
  IoLocationOutline,
  IoPersonOutline
} from "react-icons/io5";

import { startChatWithUser } from "../utils/startChat.js";
import { getAllChats } from "../apiCalls/chatApi.js";
import { setAllChats, setSelectedChat } from "../redux/userSlice.js";
import store from "../redux/store.js";
import registerSocketListeners from "../sockets/socketListeners.js";
import { formatChatPreviewTime } from "../utils/messageDate.js";
import Avatar from "./Avatar.jsx";
import {
  getEffectivePresenceStatus,
} from "../utils/presenceStatus.js";
import PresenceIcon from "./PresenceIcon.jsx";

function UserList({ searchKey, socket }) {
  const {
    allUsers,
    allChats,
    user: currentUser,
    selectedChat,
    typingChats,
    presence,
    messagesByChat,
  } = useSelector((state) => state.userReducer);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const previewRefreshKeysRef = useRef(new Set());

  // A stale shared Chat.lastMessage can still point at a message hidden only
  // for this user. Re-fetch personalized previews instead of showing that
  // local deletion placeholder in the sidebar.
  useEffect(() => {
    if (!currentUser?._id || !Array.isArray(allChats)) return;

    const stalePreviewChats = allChats.filter((chat) =>
      chat?.lastMessage?.deletedFor?.some(
        (id) => String(id?._id || id) === String(currentUser._id),
      ),
    );

    let needsRefresh = false;
    stalePreviewChats.forEach((chat) => {
      const messageId = chat.lastMessage?._id;
      const key = `${chat._id}:${messageId || "unknown"}`;
      if (previewRefreshKeysRef.current.has(key)) return;
      previewRefreshKeysRef.current.add(key);
      needsRefresh = true;
    });

    if (!needsRefresh) return;

    let cancelled = false;
    getAllChats()
      .then((response) => {
        if (
          !cancelled &&
          response?.success &&
          Array.isArray(response.data)
        ) {
          dispatch(setAllChats(response.data));
        }
      })
      .catch(() => {
        // Keep the cached visible-message fallback below when refresh fails.
      });

    return () => {
      cancelled = true;
    };
  }, [allChats, currentUser?._id, dispatch]);

  useEffect(() => {
    const handleReceiveMessage = (data) => {
      const updatedChat = data.chat;

      if (!updatedChat) {
        return;
      }

      const chats = store.getState().userReducer.allChats || [];

      const chatExists = chats.some(
        (chat) => String(chat._id) === String(updatedChat._id),
      );

      const updatedChats = chatExists
        ? chats.map((chat) =>
          String(chat._id) === String(updatedChat._id) ? updatedChat : chat,
        )
        : [...chats, updatedChat];

      updatedChats.sort(
        (firstChat, secondChat) =>
          new Date(secondChat.updatedAt || 0) -
          new Date(firstChat.updatedAt || 0),
      );

      dispatch(setAllChats(updatedChats));
    };

    const handleMessageChanged = (data) => {
      if (!data?.message?._id || !data?.chatId) return;

      const state = store.getState().userReducer;
      const existingChats = state.allChats || [];
      const updatedChats = existingChats.map((chat) => {
        const lastMessageId = chat.lastMessage?._id || chat.lastMessage;
        if (
          String(chat._id) !== String(data.chatId) ||
          String(lastMessageId) !== String(data.message._id)
        ) return chat;
        return { ...chat, lastMessage: data.message };
      });

      dispatch(setAllChats(updatedChats));

      const activeChat = state.selectedChat;
      const activeLastMessageId = activeChat?.lastMessage?._id || activeChat?.lastMessage;
      if (
        String(activeChat?._id) === String(data.chatId) &&
        String(activeLastMessageId) === String(data.message._id)
      ) {
        dispatch(setSelectedChat({ ...activeChat, lastMessage: data.message }));
      }
    };

    return registerSocketListeners(socket, {
      onReceiveMessage: handleReceiveMessage,
      onMessageChanged: handleMessageChanged,
    });
  }, [socket, dispatch]);

  if (!currentUser?._id) {
    return null;
  }

  const startNewChat = async (searchedUserId) => {
    await startChatWithUser({
      currentUserId: currentUser._id,
      targetUserId: searchedUserId,
      allChats,
      dispatch,
    });
  };

  const findChatWithUser = (userId) => {
    return (allChats || []).find((chat) => {
      const memberIds = (chat.members || [])
        .filter(Boolean)
        .map((member) => String(member?._id || member));

      return (
        memberIds.includes(String(currentUser._id)) &&
        memberIds.includes(String(userId))
      );
    });
  };

  const openChat = (selectedUserId) => {
    const chat = findChatWithUser(selectedUserId);

    if (chat) {
      dispatch(setSelectedChat(chat));
    }
  };

  const normalizedSearchKey = (searchKey || "").trim().toLowerCase();

  const visibleUsers = (allUsers || [])
    .filter((user) => {
      if (String(user?._id) === String(currentUser._id)) {
        return false;
      }

      const firstName = (user?.firstName || "").toLowerCase();
      const lastName = (user?.lastName || "").toLowerCase();
      const fullName = `${firstName} ${lastName}`.trim();

      const matchesSearch =
        firstName.includes(normalizedSearchKey) ||
        lastName.includes(normalizedSearchKey) ||
        fullName.includes(normalizedSearchKey);

      const alreadyHasChat = Boolean(findChatWithUser(user._id));

      if (normalizedSearchKey) {
        return matchesSearch;
      }

      return alreadyHasChat;
    })
    .sort((firstUser, secondUser) => {
      if (normalizedSearchKey) {
        return 0;
      }

      const firstUserChat = findChatWithUser(firstUser._id);
      const secondUserChat = findChatWithUser(secondUser._id);

      return (
        new Date(secondUserChat?.updatedAt || 0) -
        new Date(firstUserChat?.updatedAt || 0)
      );
    });

  const hasSearchQuery = normalizedSearchKey.length > 0;
  const hasSearchResults = visibleUsers.length > 0;

  return (
    <div>
      {hasSearchQuery && !hasSearchResults ? (
        <div className="flex flex-col items-center px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E5E5E5] bg-[#F7F7F5] text-[#171717]">
            <IoSearch className="text-xl" />
          </div>

          <h3 className="mt-4 text-sm font-semibold text-[#171717]">
            No users found
          </h3>

          <p className="mt-2 max-w-[240px] text-xs leading-5 text-[#737373]">
            We couldn't find anyone matching{" "}
            <span className="font-medium text-[#737373]">
              "{searchKey.trim()}"
            </span>
            .
          </p>

          <p className="mt-1 text-xs text-[#737373]">
            Try checking the spelling or search for another name.
          </p>
        </div>
      ) : (
        visibleUsers.map((user) => {
          const userChat = findChatWithUser(user._id);

          const effectivePresenceStatus = getEffectivePresenceStatus({
            user,
            livePresence: presence?.[String(user._id)],
          });

          const isTyping =
            !!userChat?._id &&
            !!typingChats[userChat._id] &&
            String(typingChats[userChat._id]) !== String(currentUser._id);

          const storedLastMessage = userChat?.lastMessage;
          const storedLastMessageHiddenForMe = storedLastMessage?.deletedFor?.some(
            (id) => String(id?._id || id) === String(currentUser?._id),
          );
          const cachedMessages = messagesByChat?.[String(userChat?._id)]?.messages;
          const cachedLastMessage =
            Array.isArray(cachedMessages) && cachedMessages.length
              ? cachedMessages[cachedMessages.length - 1]
              : null;

          // The open conversation's message cache is already filtered by the
          // server for this user. Use its newest visible message whenever the
          // shared chat preview still points at a locally deleted message.
          const lastMessage =
            storedLastMessageHiddenForMe &&
            cachedLastMessage?._id &&
            String(cachedLastMessage._id) !== String(storedLastMessage?._id)
              ? cachedLastMessage
              : storedLastMessage;
          const lastMessageType = lastMessage?.type;
          const lastMessageText = lastMessage?.text?.trim() || "";
          const lastMessageDeletedForMe = lastMessage?.deletedFor?.some(
            (id) => String(id?._id || id) === String(currentUser?._id),
          );
          const lastMessageDeleted =
            !!lastMessage?.deletedForEveryone || lastMessageDeletedForMe;

          const lastMessageTime = formatChatPreviewTime(lastMessage?.createdAt);

          const lastMessageSenderId =
            typeof lastMessage?.sender === "object"
              ? lastMessage?.sender?._id
              : lastMessage?.sender;

          const currentUserId = String(currentUser._id);

          const isLastMessageMine =
            String(lastMessageSenderId) === currentUserId;

          const unreadCount =
            String(lastMessageSenderId) !== currentUserId
              ? Number(userChat?.unreadMessageCount?.[currentUserId]) || 0
              : 0;

          const isSelected =
            String(selectedChat?._id) === String(userChat?._id);

          const userClass = isSelected
            ? "aetherion-user-row-selected border-l-[3px] border-l-[#73736C]"
            : "aetherion-user-row-idle border-l-[3px] border-l-transparent";

          return (
            <div
              key={user._id}
              onClick={() => openChat(user._id)}
              className={`aetherion-user-row group relative cursor-pointer border-b border-[#E5E5E5] px-3 py-4 transition-colors duration-150 ${userClass}`}
            >
              <div className="flex items-center gap-3">
                {/* PROFILE PICTURE */}

                <button
                  type="button"
                  onMouseDown={(event) => {
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();

                    navigate(`/contact-profile/${user._id}`);
                  }}
                  className="group/avatar relative z-30 shrink-0 rounded-full"
                  aria-label={`View ${user.firstName} ${user.lastName}'s profile`}
                  title={`View ${user.firstName} ${user.lastName}'s profile`}
                >
                  <Avatar
                    profilePic={user.profilePic}
                    initials={[
                      (user.firstName || "").trim().charAt(0),
                      ...(user.lastName || "")
                        .trim()
                        .split(/\s+/)
                        .map((name) => name.charAt(0)),
                    ]
                      .filter(Boolean)
                      .slice(0, 3)
                      .join("")
                      .toUpperCase()}
                    alt={`${user.firstName} ${user.lastName}`}
                    decoration={user.avatarDecoration}
                    size="md"
                    avatarClassName="bg-[#E5E5E5] text-[#FFFFFF] font-bold transition duration-200 group-hover/avatar:scale-[1.04]"
                  >
                    <div className="absolute -bottom-0.5 -right-0.5 z-20 flex h-3.5 w-3.5 items-center justify-center">
                      <PresenceIcon
                        status={effectivePresenceStatus}
                        size="small"
                      />
                    </div>
                  </Avatar>
                </button>

                <div className="min-w-0 flex-1">
                  {/* NAME + TIME */}
                  <div className="flex items-center gap-3">
                    <div
                      className={`min-w-0 flex-1 truncate text-sm font-semibold transition-colors ${isSelected || unreadCount > 0
                        ? "text-[#737373]"
                        : "text-[#171717]"
                        }`}
                    >
                      {`${user.firstName} ${user.lastName}`}
                    </div>

                    {lastMessageTime && (
                      <span
                        className={`shrink-0 text-[10px] font-medium ${unreadCount > 0 && !isSelected
                          ? "text-[#737373]"
                          : "text-[#737373]"
                          }`}
                      >
                        {lastMessageTime}
                      </span>
                    )}
                  </div>

                  {/* LAST MESSAGE */}
                  <div className="mt-1 flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      {/* MESSAGE STATUS */}

                      {userChat &&
                        lastMessage?._id &&
                        !lastMessageDeleted &&
                        isLastMessageMine &&
                        (lastMessage?.read ? (
                          <IoCheckmarkDone
                            className="shrink-0 text-sm text-[#53BDEB]"
                            aria-label="Seen"
                            title="Seen"
                          />
                        ) : (
                          <IoCheckmark
                            className="shrink-0 text-sm text-[#737373]"
                            aria-label="Sent"
                            title="Sent"
                          />
                        ))}

                      {/* MESSAGE PREVIEW */}
                      <div
                        className={`flex min-w-0 flex-1 items-center gap-1.5 text-xs ${isTyping
                          ? "font-semibold italic text-[#171717]"
                          : unreadCount > 0 && !isSelected
                            ? "font-semibold text-[#999999]"
                            : isSelected
                              ? "text-[#737373]"
                              : "text-[#737373]"
                          }`}
                      >
                        {isTyping ? (
                          <span className="truncate">typing...</span>
                        ) : !userChat ? (
                          <span className="truncate">{user.email}</span>
                        ) : lastMessageDeleted ? (
                          <span className="truncate italic">
                            {lastMessage?.deletedForEveryone ? "This message was deleted" : "Deleted for you"}
                          </span>
                        ) : lastMessageType === "gif" ? (
                          <span className="truncate">GIF</span>
                        ) : lastMessageType === "image" ? (
                          <>
                            <IoImageOutline className="shrink-0 text-sm" />

                            <span className="truncate">
                              {lastMessageText || "Photo"}
                            </span>
                          </>
                        ) : lastMessageType === "audio" ? (
                          <>
                            <IoMicOutline className="shrink-0 text-sm" />
                            <span className="truncate">Voice message</span>
                          </>
                        ) : lastMessageType === "video" ? (
                          <>
                            <IoVideocamOutline className="shrink-0 text-sm" />

                            <span className="truncate">
                              {lastMessageText || "Video"}
                            </span>
                          </>
                        ) : lastMessageType === "document" ? (
                          <>
                            <IoDocumentTextOutline className="shrink-0 text-sm" />

                            <span className="truncate">
                              {lastMessage?.document?.name || "Document"}
                            </span>
                          </>
                        ) : lastMessageType === "poll" ? (
                          <>
                            <IoStatsChartOutline className="shrink-0 text-sm" />

                            <span className="truncate">
                              {lastMessageText || "Poll"}
                            </span>
                          </>
                        ) : lastMessageType === "location" ? (
                          <>
                            <IoLocationOutline className="shrink-0 text-sm" />

                            <span className="truncate">
                              Location
                            </span>
                          </>
                        ) : lastMessageType === "contact" ? (
                          <>
                            <IoPersonOutline className="shrink-0 text-sm" />

                            <span className="truncate">
                              Contact
                            </span>
                          </>
                        ) : (
                          <span className="truncate">
                            {lastMessageText || "No messages yet."}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* UNREAD COUNT */}
                    {unreadCount > 0 && !isSelected && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#171717] px-1.5 text-[10px] font-bold text-[#FFFFFF]">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                  </div>
                </div>

                {/* START CHAT */}
                {!userChat && (
                  <button
                    type="button"
                    className="shrink-0 rounded-lg bg-[#171717] px-3 py-2 text-xs font-semibold text-[#FFFFFF] transition hover:bg-[#333333]"
                    onClick={(event) => {
                      event.stopPropagation();
                      startNewChat(user._id);
                    }}
                  >
                    Start Chat
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

export default UserList;
