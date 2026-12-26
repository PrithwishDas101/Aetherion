import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { FiArrowLeft, FiCopy, FiCornerUpLeft, FiMic, FiShare2, FiSmile, FiSquare, FiStar, FiTrash2, FiX } from "react-icons/fi";
import { MdKeyboard } from "react-icons/md";
import { FaPaperPlane } from "react-icons/fa";
import toast from "react-hot-toast";

import {
  createMessage,
  createMediaMessage,
  getAllMessages,
  editMessage as updateMessage,
  deleteMessage as removeMessage,
  reactToMessage as toggleMessageReaction,
  toggleMessageStar,
  forwardMessages as forwardSelectedMessages,
} from "../apiCalls/messageApi.js";
import {
  createPoll,
  voteOnPoll,
} from "../apiCalls/pollApi.js";
import { clearUnreadMessage, createChat, getAllChats } from "../apiCalls/chatApi.js";
import { setAllChats, setSelectedChat, setChatMessages } from "../redux/userSlice.js";
import store from "../redux/store.js";
import {
  logSafeClientDiagnostic,
  logSafeClientError,
} from "../utils/safeLogging.js";

import {
  formatDateLabel,
  shouldShowDateSeparator,
  formatLastSeen,
} from "../utils/messageDate.js";

import MessageBubble from "./MessageBubble.jsx";
import DateSeparator from "./DateSeparator.jsx";
import ReplyPreview from "./ReplyPreview.jsx";
import Avatar from "./Avatar.jsx";
import MessageMediaPicker from "./MessageMediaPicker.jsx";
import MessageComposer from "./MessageComposer/MessageComposer.jsx";
import CameraModal from "./Camera/CameraModal.jsx";
import NewMessageDivider from "./NewMessageDivider.jsx";
import MediaViewer from "./Camera/MediaViewer.jsx";
import GalleryModal from "./Gallery/GalleryModal.jsx";
import DocumentModal from "./Documents/DocumentModal.jsx";
import PollModal from "./Poll/PollModal.jsx";
import LocationModal from "./Location/LocationModal.jsx";
import ContactsModal from "./Contacts/ContactsModal.jsx";
import ForwardMessagesModal from "./ForwardMessagesModal.jsx";
import {
  getEffectivePresenceStatus,
  PRESENCE_STATUS,
} from "../utils/presenceStatus.js";

import PresenceIcon from "./PresenceIcon.jsx";

import {
  sendMessage as emitSendMessage,
  sendMessageChanged,
  sendTyping,
  sendStopTyping,
  sendPollUpdate
} from "../sockets/socketEmitters.js";

import registerSocketListeners from "../sockets/socketListeners.js";

const VIDEO_FILE_EXTENSIONS = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/ogg": ".ogg",
  "video/x-matroska": ".mkv",
};

const getMediaMessageType = (file) => {
  const mimeType = file?.type?.toLowerCase() || "";

  if (mimeType === "image/gif") {
    return "gif";
  }

  return mimeType.startsWith("video/") ? "video" : "image";
};

const getVideoFileExtension = (blob) => {
  const mimeType = getVideoMimeType(blob);

  return VIDEO_FILE_EXTENSIONS[mimeType] || ".webm";
};

const getVideoMimeType = (blob) =>
  blob?.type?.split(";")[0]?.trim().toLowerCase() || "";

const getVideoBlobForUpload = (blob) => {
  const mimeType = getVideoMimeType(blob);

  if (!mimeType || mimeType === blob.type) {
    return blob;
  }

  return new Blob([blob], { type: mimeType });
};

const Chat = ({ socket }) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { selectedChat, user, allUsers, allChats, typingChats, presence, messagesByChat } =
    useSelector((state) => state.userReducer);

  const [message, setMessage] = useState("");
  const [activeMessageActionsId, setActiveMessageActionsId] = useState(null);
  const [isMessageSelectionMode, setIsMessageSelectionMode] = useState(false);
  const [isTouchSelectionMode, setIsTouchSelectionMode] = useState(false);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [showForwardModal, setShowForwardModal] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState([]);
  const [isBulkActionRunning, setIsBulkActionRunning] = useState(false);
  const [allMessages, setAllMessages] = useState([]);
  const [isMessagesLoading, setIsMessagesLoading] = useState(false);
  // Cached history can be positioned immediately; this is separate from the
  // server-loaded state used before acknowledging messages as read.
  const [
    messagesReadyForInitialPositionChatId,
    setMessagesReadyForInitialPositionChatId,
  ] = useState(null);
  const [messagesLoadedForChatId, setMessagesLoadedForChatId] = useState(null);
  const [isSending, setIsSending] = useState(false);
  const [voiceRecordingStatus, setVoiceRecordingStatus] = useState("idle");
  const [voiceRecordingSeconds, setVoiceRecordingSeconds] = useState(0);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState(null);
  const [voicePreviewBlob, setVoicePreviewBlob] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [showDocumentModal, setShowDocumentModal] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showContactsModal, setShowContactsModal] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [mediaViewerMessageId, setMediaViewerMessageId] = useState(null);

  // NEW MESSAGE DIVIDER
  const [newMessageCount, setNewMessageCount] = useState(0);
  const [firstNewMessageId, setFirstNewMessageId] = useState(null);
  const [dividerVisible, setDividerVisible] = useState(false);

  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  const messageInputRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const messagesContentRef = useRef(null);
  const selectedChatRef = useRef(selectedChat);
  selectedChatRef.current = selectedChat;

  const typingTimeout = useRef(null);
  const highlightTimeoutRef = useRef(null);
  const messageRequestIdRef = useRef(0);
  const messagesFetchingByChatRef = useRef(new Set());
  const socketMessagesDuringFetchRef = useRef({});

  const messageRefs = useRef({});
  const temporaryMediaUrlsRef = useRef(new Set());
  const voiceRecorderRef = useRef(null);
  const voiceStreamRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const voiceRecordingStartedAtRef = useRef(0);
  const voiceDiscardOnStopRef = useRef(false);
  const voicePreviewUrlRef = useRef(null);
  const voiceRequestIdRef = useRef(0);

  const stopVoiceResources = useCallback(() => {
    voiceRequestIdRef.current += 1;
    const recorder = voiceRecorderRef.current;
    if (recorder) {
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* The recorder may already be stopping. */ }
      }
    }
    voiceRecorderRef.current = null;
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
    voiceStreamRef.current = null;
    voiceChunksRef.current = [];
    voiceRecordingStartedAtRef.current = 0;
    voiceDiscardOnStopRef.current = false;
    if (voicePreviewUrlRef.current) {
      URL.revokeObjectURL(voicePreviewUrlRef.current);
      voicePreviewUrlRef.current = null;
    }
  }, []);

  const resetVoiceDraft = useCallback(() => {
    stopVoiceResources();
    setVoiceRecordingStatus("idle");
    setVoiceRecordingSeconds(0);
    setVoicePreviewUrl(null);
    setVoicePreviewBlob(null);
  }, [stopVoiceResources]);

  const createTemporaryMediaUrl = (file) => {
    const url = URL.createObjectURL(file);

    temporaryMediaUrlsRef.current.add(url);

    return url;
  };

  useEffect(() => {
    const messageMediaUrls = new Set(
      allMessages
        .map((currentMessage) => currentMessage.mediaUrl)
        .filter((mediaUrl) => typeof mediaUrl === "string"),
    );

    for (const url of temporaryMediaUrlsRef.current) {
      if (!messageMediaUrls.has(url)) {
        URL.revokeObjectURL(url);
        temporaryMediaUrlsRef.current.delete(url);
      }
    }
  }, [allMessages]);

  useEffect(
    () => () => {
      stopVoiceResources();
      for (const url of temporaryMediaUrlsRef.current) {
        URL.revokeObjectURL(url);
      }

      temporaryMediaUrlsRef.current.clear();
    },
    [stopVoiceResources],
  );

  // SCROLL STATE
  const hasInitialScrolledRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const previousMessageCountRef = useRef(0);

  const newMessageCountRef = useRef(0);
  const dividerVisibleRef = useRef(false);

  // Capture the unread count BEFORE it gets cleared in Redux.
  const initialUnreadCountRef = useRef(0);

  // Prevent duplicate read requests while scrolling.
  const isClearingUnreadRef = useRef(false);

  useEffect(() => {
    setActiveMessageActionsId(null);
    setIsMessageSelectionMode(false);
    setIsTouchSelectionMode(false);
    setShowBulkDeleteModal(false);
    setShowForwardModal(false);
    setSelectedMessageIds([]);
    resetVoiceDraft();
  }, [selectedChat?._id, resetVoiceDraft]);

  useEffect(() => {
    if (!isMessageSelectionMode) return undefined;
    const handleSelectionKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsMessageSelectionMode(false);
        setIsTouchSelectionMode(false);
        setShowBulkDeleteModal(false);
        setSelectedMessageIds([]);
      }
    };
    window.addEventListener("keydown", handleSelectionKeyDown);
    return () => window.removeEventListener("keydown", handleSelectionKeyDown);
  }, [isMessageSelectionMode]);

  const isTyping =
    !!selectedChat?._id &&
    !!typingChats[selectedChat._id] &&
    String(typingChats[selectedChat._id]) !== String(user._id);

  const selectedUser = selectedChat?.members?.find(
    (member) => String(member._id) !== String(user._id),
  );

  const selectedUserPresence = selectedUser?._id
    ? presence[String(selectedUser._id)]
    : null;

  const effectivePresenceStatus = getEffectivePresenceStatus({
    user: selectedUser,
    livePresence: selectedUserPresence,
  });

  const selectedUserLastSeen = selectedUser?._id
    ? presence[String(selectedUser._id)]?.lastSeen
    : null;

  const unreadMessageCount = Number(selectedChat?.unreadMessageCount?.[String(user._id)]) || 0;

  // SCROLL HELPERS
  const scrollToBottom = (behavior = "auto") => {
    const container = messagesContainerRef.current;

    if (!container) {
      return;
    }

    if (behavior === "smooth") {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
      return;
    }

    // Initial positioning must be deterministic; CSS smooth scrolling should
    // not turn an initial jump into an interruptible animation.
    container.scrollTop = container.scrollHeight;
  };

  const scrollMessageToTop = (messageElement) => {
    const container = messagesContainerRef.current;

    if (!container || !messageElement) {
      return false;
    }

    const containerRect = container.getBoundingClientRect();
    const messageRect = messageElement.getBoundingClientRect();
    const containerStyle = window.getComputedStyle(container);
    const topPadding = Number.parseFloat(containerStyle.paddingTop) || 0;
    const offset =
      messageRect.top -
      containerRect.top -
      container.clientTop -
      topPadding;

    // Set scrollTop on the actual chat scroller instead of scrollIntoView,
    // which may scroll outer ancestors and obey CSS smooth-scroll settings.
    container.scrollTop = Math.max(0, container.scrollTop + offset);
    return true;
  };

  const setNewMessagesState = (count, firstMessageId = null) => {
    newMessageCountRef.current = count;

    setNewMessageCount(count);
    setFirstNewMessageId(firstMessageId);
  };

  // GET CONTACTS
  const contactUsers = (allUsers || []).filter((contact) => {
    if (!contact?._id || String(contact._id) === String(user?._id)) {
      return false;
    }

    return (allChats || []).some((chat) => {
      const memberIds = (chat.members || [])
        .filter(Boolean)
        .map((member) =>
          String(member?._id || member),
        );

      return (
        memberIds.includes(String(user._id)) &&
        memberIds.includes(String(contact._id))
      );
    });
  });

  // CLEAR UNREAD MESSAGES once the current user has reached the latest messages.
  const clearUnreadMessages = async () => {
    const chatId = String(selectedChatRef.current?._id || "");

    if (!chatId || isClearingUnreadRef.current) {
      return;
    }

    isClearingUnreadRef.current = true;

    try {
      const response = await clearUnreadMessage(chatId);

      if (!response?.success) {
        console.error("Unable to clear unread messages.");
        return;
      }

      if (response?.data) {
        updateChatListOnly(response.data);

        // The request may finish after the user switches conversations. Only
        // refresh selectedChat when the same conversation is still active.
        if (String(selectedChatRef.current?._id) === chatId) {
          dispatch(setSelectedChat(response.data));
        }
      }
    } catch (error) {
      logSafeClientError("Clear unread messages", error);
    } finally {
      isClearingUnreadRef.current = false;
    }
  };

  const leaveChat = () => {
    dividerVisibleRef.current = false;
    setDividerVisible(false);
    newMessageCountRef.current = 0;
    setNewMessageCount(0);
    setFirstNewMessageId(null);
    // Leaving a conversation is not proof that the user read its latest
    // messages. The unread counter is cleared only after reaching the bottom.
    dispatch(setSelectedChat(null));
  };

  const handleMessagesScroll = () => {
    const container = messagesContainerRef.current;

    if (!container) {
      return;
    }

    // Message actions belong to their anchor. Dismiss them as soon as
    // the conversation moves so they cannot drift over the composer.
    setActiveMessageActionsId(null);

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;

    const isNearBottom = distanceFromBottom <= 120;

    isNearBottomRef.current = isNearBottom;

    setShowScrollToBottom(!isNearBottom);

    // Do not mark messages read merely because the unread-first position is
    // mounted. The user must actually reach the end of the loaded timeline.
    if (
      distanceFromBottom <= 24 &&
      unreadMessageCount > 0 &&
      hasInitialScrolledRef.current &&
      messagesLoadedForChatId === String(selectedChat?._id)
    ) {
      clearUnreadMessages();
    }
  };

  // CAMERA
  const openCamera = () => {
    setShowMediaPicker(false);
    setShowCameraModal(true);
  };

  const closeCamera = () => {
    setShowCameraModal(false);
  };

  // GALLERY
  const openGallery = () => {
    setShowMediaPicker(false);
    setShowCameraModal(false);
    setShowGalleryModal(true);
  };

  const closeGallery = () => {
    setShowGalleryModal(false);
  };

  // DOCUMENT
  const openDocument = () => {
    setShowMediaPicker(false);
    setShowCameraModal(false);
    setShowGalleryModal(false);

    setShowDocumentModal(true);
  };

  const closeDocument = () => {
    setShowDocumentModal(false);
  };

  // LOCATION
  const openLocation = () => {
    setShowMediaPicker(false);
    setShowCameraModal(false);
    setShowGalleryModal(false);
    setShowDocumentModal(false);
    setShowPollModal(false);

    setShowLocationModal(true);
  };

  const closeLocation = () => {
    setShowLocationModal(false);
  };

  // CONTACTS
  const openContacts = () => {
    setShowMediaPicker(false);
    setShowCameraModal(false);
    setShowGalleryModal(false);
    setShowDocumentModal(false);
    setShowPollModal(false);
    setShowLocationModal(false);

    setShowContactsModal(true);
  };

  const closeContacts = () => {
    setShowContactsModal(false);
  };

  // OPEN CONTACT CHAT
  const handleContactChat = async (contactUserId) => {
    if (!contactUserId || !user?._id) {
      return;
    }

    try {
      // CHECK FOR EXISTING CHAT
      const existingChat = (allChats || []).find((chat) => {
        const memberIds = (chat.members || [])
          .filter(Boolean)
          .map((member) =>
            String(member?._id || member),
          );

        return (
          memberIds.includes(String(user._id)) &&
          memberIds.includes(String(contactUserId))
        );
      });

      // EXISTING CHAT → OPEN IT
      if (existingChat) {
        dispatch(setSelectedChat(existingChat));
        setShowContactsModal(false);
        return;
      }

      // NO CHAT → CREATE ONE
      const response = await createChat([
        user._id,
        contactUserId,
      ]);

      if (!response?.success) {
        toast.error(
          response?.message ||
          "Unable to create chat.",
        );
        return;
      }

      const newChat = response.data;

      const chatAlreadyExists = (allChats || []).some(
        (chat) =>
          String(chat._id) === String(newChat._id),
      );

      dispatch(
        setAllChats(
          chatAlreadyExists
            ? allChats
            : [...(allChats || []), newChat],
        ),
      );

      dispatch(setSelectedChat(newChat));
      setShowContactsModal(false);
    } catch (error) {
      logSafeClientError("Open contact chat", error);

      toast.error(
        error?.response?.data?.message ||
        "Unable to open chat.",
      );
    }
  };

  // SEND LOCATION
  const handleSendLocation = async (coordinates) => {
    if (
      !selectedChat?._id ||
      !coordinates ||
      isSending
    ) {
      return false;
    }

    const latitude = Number(coordinates.latitude);
    const longitude = Number(coordinates.longitude);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      toast.error("Invalid location coordinates.");
      return false;
    }

    isNearBottomRef.current = true;

    try {
      setIsSending(true);

      const response = await createMessage({
        chatId: selectedChat._id,
        type: "location",
        text: "",
        location: {
          latitude,
          longitude,
          address: null,
        },
        replyTo: replyingTo?._id || null,
      });

      if (!response?.success) {
        toast.error(
          response?.message ||
          "Unable to send location.",
        );

        return false;
      }

      const createdMessage = response.data;

      if (!createdMessage) {
        toast(
          "Location sent. It could not be displayed in the chat yet.",
          { icon: null },
        );

        return false;
      }

      setAllMessages(
        (previousMessages) => {
          const alreadyExists =
            previousMessages.some(
              (currentMessage) =>
                String(currentMessage._id) ===
                String(createdMessage._id),
            );

          if (alreadyExists) {
            return previousMessages;
          }

          return [
            ...previousMessages,
            createdMessage,
          ];
        },
      );

      emitSendMessage(socket, {
        message: createdMessage,
        chat: response.chat,
        members:
          selectedChat.members.map(
            (member) =>
              String(member._id),
          ),
      });

      if (response.chat) {
        updateChatInRedux(response.chat);
      }

      setReplyingTo(null);
      setShowLocationModal(false);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Send location", error);

      toast.error(
        error?.response?.data?.message ||
        error?.message ||
        "Unable to send location.",
      );

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // SEND DOCUMENTS
  const handleSendDocuments = async (documentData) => {
    const items = documentData?.items || [];

    if (
      !items.length ||
      !selectedChat?._id ||
      isSending
    ) {
      return false;
    }

    isNearBottomRef.current = true;

    try {
      setIsSending(true);

      const uploadResults = await Promise.all(
        items.map(async (item) => {
          const file = item?.file;

          if (!file) {
            return null;
          }

          const localPreviewUrl =
            URL.createObjectURL(file);

          const temporaryMessageId =
            `temp-document-${Date.now()}-${item.id}`;

          const temporaryMessage = {
            _id: temporaryMessageId,
            chatId: selectedChat._id,
            sender: user._id,
            type: "document",
            text: documentData.caption?.trim() || "",
            mediaUrl: localPreviewUrl,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type,
            replyTo: replyingTo || null,
            read: false,
            createdAt: new Date().toISOString(),
            isUploading: true,
          };

          setAllMessages((previousMessages) => [
            ...previousMessages,
            temporaryMessage,
          ]);

          try {
            const formData = new FormData();

            formData.append(
              "chatId",
              selectedChat._id,
            );

            formData.append(
              "type",
              "document",
            );

            formData.append(
              "text",
              documentData.caption?.trim() || "",
            );

            formData.append(
              "media",
              file,
              file.name,
            );

            formData.append(
              "replyTo",
              replyingTo?._id || "",
            );

            const response =
              await createMediaMessage(formData);

            if (!response?.success) {
              throw new Error(
                response?.message ||
                "Unable to send document.",
              );
            }

            setAllMessages(
              (previousMessages) =>
                previousMessages.map(
                  (currentMessage) => {
                    if (
                      String(
                        currentMessage._id,
                      ) !==
                      String(
                        temporaryMessageId,
                      )
                    ) {
                      return currentMessage;
                    }

                    if (
                      currentMessage.mediaUrl?.startsWith(
                        "blob:",
                      )
                    ) {
                      URL.revokeObjectURL(
                        currentMessage.mediaUrl,
                      );
                    }

                    return response.data;
                  },
                ),
            );

            emitSendMessage(socket, {
              message: response.data,
              chat: response.chat,
              members:
                selectedChat.members.map(
                  (member) =>
                    String(member._id),
                ),
            });

            if (response?.chat) {
              updateChatInRedux(
                response.chat,
              );
            }

            return true;
          } catch (error) {
            logSafeClientError("Document upload", error);

            setAllMessages(
              (previousMessages) =>
                previousMessages.filter(
                  (currentMessage) => {
                    if (
                      String(
                        currentMessage._id,
                      ) !==
                      String(
                        temporaryMessageId,
                      )
                    ) {
                      return true;
                    }

                    if (
                      currentMessage.mediaUrl?.startsWith(
                        "blob:",
                      )
                    ) {
                      URL.revokeObjectURL(
                        currentMessage.mediaUrl,
                      );
                    }

                    return false;
                  },
                ),
            );

            throw error;
          }
        }),
      );

      const successfulUploads =
        uploadResults.filter(Boolean);

      if (!successfulUploads.length) {
        toast.error(
          "Unable to send document.",
        );

        return false;
      }

      setReplyingTo(null);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Document sending", error);

      toast.error(
        error?.response?.data?.message ||
        error?.message ||
        "Unable to send document.",
      );

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // SEND CONTACTS
  const handleSendContacts = async (selectedContacts) => {
    if (
      !selectedChat?._id ||
      !selectedContacts?.length ||
      isSending
    ) {
      return false;
    }

    isNearBottomRef.current = true;

    try {
      setIsSending(true);

      for (const contact of selectedContacts) {
        const response = await createMessage({
          chatId: selectedChat._id,
          type: "contact",
          text: "",
          contact: {
            userId: contact._id,
            firstName: contact.firstName || "",
            lastName: contact.lastName || "",
            email: contact.email || "",
            profilePic: contact.profilePic || "",
          },
          replyTo: replyingTo?._id || null,
        });

        if (!response?.success) {
          throw new Error(
            response?.message ||
            "Unable to send contact.",
          );
        }

        const createdMessage = response.data;

        if (!createdMessage) {
          throw new Error(
            "Contact was sent, but the message could not be loaded.",
          );
        }

        setAllMessages((previousMessages) => {
          const alreadyExists = previousMessages.some(
            (currentMessage) =>
              String(currentMessage._id) ===
              String(createdMessage._id),
          );

          if (alreadyExists) {
            return previousMessages;
          }

          return [
            ...previousMessages,
            createdMessage,
          ];
        });

        emitSendMessage(socket, {
          message: createdMessage,
          chat: response.chat,
          members: selectedChat.members.map(
            (member) => String(member._id),
          ),
        });

        if (response?.chat) {
          updateChatInRedux(response.chat);
        }
      }

      setReplyingTo(null);
      setShowContactsModal(false);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Send contacts", error);

      toast.error(
        error?.response?.data?.message ||
        error?.message ||
        "Unable to send contact.",
      );

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // POLL
  const openPoll = () => {
    setShowMediaPicker(false);
    setShowCameraModal(false);
    setShowGalleryModal(false);
    setShowDocumentModal(false);

    setShowPollModal(true);
  };

  const closePoll = () => {
    setShowPollModal(false);
  };

  // CREATE POLL
  const handleCreatePoll = async (pollData) => {
    if (
      !selectedChat?._id ||
      !pollData?.question?.trim() ||
      !Array.isArray(pollData?.options) ||
      pollData.options.length < 2 ||
      isSending
    ) {
      return false;
    }

    const cleanedOptions = pollData.options
      .map((option) => option?.trim())
      .filter(Boolean);

    if (cleanedOptions.length < 2) {
      toast.error("A poll needs at least two options.");

      return false;
    }

    if (cleanedOptions.length > 10) {
      toast.error("A poll can have a maximum of 10 options.");

      return false;
    }

    isNearBottomRef.current = true;

    try {
      setIsSending(true);

      const response = await createPoll({
        chatId: selectedChat._id,
        question: pollData.question.trim(),
        options: cleanedOptions,
        allowMultipleAnswers:
          Boolean(pollData.allowMultipleAnswers),
        replyTo: replyingTo?._id || null,
      });

      if (!response?.success) {
        toast.error(
          response?.message ||
          "Unable to create poll.",
        );

        return false;
      }

      const createdMessage =
        response.data?.message || null;

      const createdPoll =
        response.data?.poll || null;

      const updatedChat =
        response.chat || response.data?.chat || null;

      if (!createdMessage) {
        console.error("Poll created but no message was returned.");

        toast(
          "Poll created. It could not be displayed in the chat yet.",
          { icon: null },
        );

        return false;
      }

      const pollMessage = {
        ...createdMessage,
        type: "poll",

        poll:
          createdPoll ||
          createdMessage.pollData ||
          (typeof createdMessage.poll === "object"
            ? createdMessage.poll
            : null),
      };

      setAllMessages(
        (previousMessages) => {
          const alreadyExists =
            previousMessages.some(
              (currentMessage) =>
                String(currentMessage._id) ===
                String(pollMessage._id),
            );

          if (alreadyExists) {
            return previousMessages;
          }

          return [
            ...previousMessages,
            pollMessage,
          ];
        },
      );

      emitSendMessage(socket, {
        message: pollMessage,
        chat: updatedChat,
        members:
          selectedChat.members.map(
            (member) =>
              String(member._id),
          ),
      });

      if (updatedChat) {
        updateChatInRedux(updatedChat);
      }

      setReplyingTo(null);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Create poll", error);

      toast.error(
        error?.response?.data?.message ||
        error?.message ||
        "Unable to create poll.",
      );

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // VOTE ON POLL
  const handlePollVote = async (
    pollId,
    optionIds,
  ) => {
    if (
      !pollId ||
      !Array.isArray(optionIds)
    ) {
      return false;
    }

    try {
      const response =
        await voteOnPoll(
          pollId,
          optionIds,
        );

      if (!response?.success) {
        toast.error(
          response?.message ||
          "Unable to update poll vote.",
        );

        return false;
      }

      const updatedPoll =
        response.data;

      if (!updatedPoll?._id) {
        console.error("Poll vote succeeded but no updated poll was returned.");

        toast(
          "Vote saved. The poll could not be refreshed yet.",
          { icon: null },
        );

        return false;
      }

      // UPDATE ONLY THE POLL INSIDE THE MATCHING MESSAGE
      setAllMessages(
        (previousMessages) =>
          previousMessages.map(
            (currentMessage) => {
              if (
                String(
                  currentMessage.poll?._id,
                ) !==
                String(
                  updatedPoll._id,
                )
              ) {
                return currentMessage;
              }

              return {
                ...currentMessage,
                poll: updatedPoll,
              };
            },
          ),
      );

      sendPollUpdate(socket, {
        poll: updatedPoll,
        chatId: selectedChat._id,
        sender: user._id,
        members:
          selectedChat.members.map(
            (member) =>
              String(member._id),
          ),
      });

      return true;
    } catch (error) {
      logSafeClientError("Vote on poll", error);

      toast.error(
        error?.response?.data?.message ||
        error?.message ||
        "Unable to update poll vote.",
      );

      return false;
    }
  };


  // DESKTOP MULTI-MESSAGE SELECTION
  const startMessageSelection = (selectedMessage, source = "desktop") => {
    if (!selectedMessage?._id) return;
    setActiveMessageActionsId(null);
    setIsMessageSelectionMode(true);
    setIsTouchSelectionMode(source === "touch");
    setSelectedMessageIds([String(selectedMessage._id)]);
  };

  const toggleMessageSelection = (selectedMessage) => {
    const messageId = String(selectedMessage?._id || "");
    if (!messageId) return;
    if (selectedMessageIds.includes(messageId)) {
      const next = selectedMessageIds.filter((id) => id !== messageId);
      setSelectedMessageIds(next);
      if (!next.length) setIsMessageSelectionMode(false);
      return;
    }
    if (selectedMessageIds.length >= 20) {
      toast.error("You can select up to 20 messages at a time.");
      return;
    }
    setSelectedMessageIds((previous) => [...previous, messageId]);
  };

  const cancelMessageSelection = () => {
    setIsMessageSelectionMode(false);
    setIsTouchSelectionMode(false);
    setShowBulkDeleteModal(false);
    setSelectedMessageIds([]);
  };

  const selectedMessages = allMessages.filter((item) => selectedMessageIds.includes(String(item._id)));
  const openForwardModalForMessage = (selectedMessage) => {
    if (!selectedMessage?._id || selectedMessage.deletedForEveryone) return;
    setSelectedMessageIds([String(selectedMessage._id)]);
    setShowForwardModal(true);
  };

  const openForwardModal = () => {
    if (!selectedMessages.length || selectedMessages.length > 20) return;
    if (selectedMessages.some((item) => item.deletedForEveryone)) {
      toast.error("Deleted messages cannot be forwarded.");
      return;
    }
    setShowForwardModal(true);
  };

  const closeForwardModal = () => {
    setShowForwardModal(false);
    if (!isMessageSelectionMode) setSelectedMessageIds([]);
  };

  const findForwardRecipientChat = (recipientId) => {
    const currentChats = store.getState().userReducer.allChats || [];
    const currentUserId = String(user?._id || "");
    const targetUserId = String(recipientId);

    return currentChats.find((chat) => {
      const memberIds = (chat.members || [])
        .filter(Boolean)
        .map((member) => String(member?._id || member));

      return (
        memberIds.length === 2 &&
        memberIds.includes(currentUserId) &&
        memberIds.includes(targetUserId)
      );
    });
  };

  const mergeForwardChatsIntoStore = (incomingChats) => {
    const currentChats = store.getState().userReducer.allChats || [];
    const chatsById = new Map(
      currentChats
        .filter((chat) => chat?._id)
        .map((chat) => [String(chat._id), chat]),
    );

    (incomingChats || []).forEach((chat) => {
      if (chat?._id) chatsById.set(String(chat._id), chat);
    });

    const mergedChats = [...chatsById.values()].sort(
      (first, second) =>
        new Date(second.updatedAt || 0) - new Date(first.updatedAt || 0),
    );

    dispatch(setAllChats(mergedChats));
  };

  const prepareForwardRecipientChat = async (
    recipientId,
    sourceChatId,
    shouldSelect,
  ) => {
    const existingChat = findForwardRecipientChat(recipientId);

    if (existingChat) {
      const activeChatId = String(
        store.getState().userReducer.selectedChat?._id || "",
      );

      if (shouldSelect && activeChatId === sourceChatId) {
        dispatch(setSelectedChat(existingChat));
      }

      return existingChat;
    }

    const response = await createChat([String(user._id), String(recipientId)]);

    if (!response?.success || !response.data?._id) {
      throw new Error(response?.message || "Unable to prepare destination chat.");
    }

    const destinationChat = response.data;
    mergeForwardChatsIntoStore([destinationChat]);

    // Do not steal focus if the user has already opened another conversation.
    const activeChatId = String(
      store.getState().userReducer.selectedChat?._id || "",
    );

    if (shouldSelect && activeChatId === sourceChatId) {
      dispatch(setSelectedChat(destinationChat));
    }

    return destinationChat;
  };

  const handleForwardMessages = (recipientIds) => {
    const messageIds = selectedMessages.map((item) => String(item._id));
    const normalizedRecipientIds = (recipientIds || []).map(String);

    if (
      !messageIds.length ||
      messageIds.length > 20 ||
      !normalizedRecipientIds.length ||
      normalizedRecipientIds.length > 5
    ) {
      toast.error("Choose up to 20 messages and 5 recipients.");
      return false;
    }

    const sourceChatId = String(
      store.getState().userReducer.selectedChat?._id || "",
    );
    const isSingleRecipient = normalizedRecipientIds.length === 1;

    // Close the modal and leave selection mode before any network request resolves.
    setShowForwardModal(false);
    setIsMessageSelectionMode(false);
    setIsTouchSelectionMode(false);
    setSelectedMessageIds([]);

    if (isSingleRecipient) {
      const cachedDestinationChat = findForwardRecipientChat(
        normalizedRecipientIds[0],
      );

      // Existing conversations open in the same render as the Forward click.
      if (cachedDestinationChat) {
        dispatch(setSelectedChat(cachedDestinationChat));
      }
    } else {
      // WhatsApp-style multi-recipient forwarding returns to the chat list.
      dispatch(setSelectedChat(null));
    }

    // Start forwarding immediately. Chat preparation runs alongside it so a
    // new one-to-one conversation can open without waiting for message copies.
    const forwardingRequest = forwardSelectedMessages(
      messageIds,
      normalizedRecipientIds,
    );

    normalizedRecipientIds.forEach((recipientId) => {
      void prepareForwardRecipientChat(
        recipientId,
        sourceChatId,
        isSingleRecipient,
      ).catch((error) => {
        logSafeClientError("Prepare forwarding destination chat", error);
      });
    });

    // Delivery, cache reconciliation, and feedback continue after the modal
    // and (for multi-recipient sends) the Chat component have been dismissed.
    void (async () => {
      try {
        const response = await forwardingRequest;

        if (!response?.success || !Array.isArray(response.data)) {
          toast.error(response?.message || "Messages could not be forwarded.");
          return;
        }

        const forwardedChats = response.data
          .map((item) => item.chat)
          .filter(Boolean);

        if (forwardedChats.length) {
          mergeForwardChatsIntoStore(forwardedChats);
        }

        for (const forwardResult of response.data) {
          const destinationChatId = String(forwardResult?.chat?._id || "");
          const forwardedMessages = Array.isArray(forwardResult?.messages)
            ? forwardResult.messages
            : [];

          if (!destinationChatId || !forwardedMessages.length) continue;

          const latestMessages =
            store.getState().userReducer.messagesByChat?.[destinationChatId]
              ?.messages || [];
          const messagesById = new Map(
            latestMessages.map((item) => [String(item._id), item]),
          );

          forwardedMessages.forEach((item) => {
            messagesById.set(String(item._id), item);
          });

          const mergedMessages = [...messagesById.values()].sort(
            (first, second) => {
              const dateDifference =
                new Date(first.createdAt || 0) - new Date(second.createdAt || 0);
              return (
                dateDifference ||
                String(first._id).localeCompare(String(second._id))
              );
            },
          );

          dispatch(
            setChatMessages({
              chatId: destinationChatId,
              messages: mergedMessages,
            }),
          );

          let activeChat = store.getState().userReducer.selectedChat;

          // If chat creation was slower than forwarding, use the successful
          // forward response itself to open the single destination conversation.
          if (
            isSingleRecipient &&
            sourceChatId &&
            String(activeChat?._id || "") === sourceChatId
          ) {
            dispatch(setSelectedChat(forwardResult.chat));
            activeChat = store.getState().userReducer.selectedChat;
          }

          if (String(activeChat?._id || "") === destinationChatId) {
            setAllMessages(mergedMessages);
            dispatch(setSelectedChat(forwardResult.chat));
          }
        }

        const sentCount = response.data.reduce(
          (total, item) => total + (item.messages?.length || 0),
          0,
        );

        toast.success(
          sentCount === messageIds.length
            ? "Forwarded to " +
                response.data.length +
                " " +
                (response.data.length === 1 ? "person." : "people.")
            : "Forwarded " +
                messageIds.length +
                " messages to " +
                response.data.length +
                " people.",
        );
      } catch (error) {
        logSafeClientError("Forward messages", error);
        toast.error("Messages could not be forwarded. Please try again.");
      }
    })();

    return true;
  };

  const canDeleteSelectedForEveryone = selectedMessages.length > 0 && selectedMessages.every((item) => {
    const senderId = typeof item.sender === "object" ? item.sender?._id : item.sender;
    return String(senderId) === String(user?._id) && !item.deletedForEveryone;
  });
  const allSelectedAreStarred = selectedMessages.length > 0 && selectedMessages.every((item) => item.starred);

  const handleBulkDelete = async (scope) => {
    const messagesToDelete = [...selectedMessages];
    if (!messagesToDelete.length || isBulkActionRunning) return;
    if (scope === "everyone" && !canDeleteSelectedForEveryone) {
      toast.error("You can only delete your own messages for everyone.");
      return;
    }

    const wasTouchSelectionMode = isTouchSelectionMode;
    const originalMessages = [...allMessages];
    const originalIndexes = new Map(
      messagesToDelete.map((item) => [
        String(item._id),
        originalMessages.findIndex((message) => String(message._id) === String(item._id)),
      ]),
    );

    // Optimistically remove messages before waiting for the database.
    const deletingIds = new Set(messagesToDelete.map((item) => String(item._id)));
    setAllMessages((previous) => previous.filter((item) => !deletingIds.has(String(item._id))));
    setIsMessageSelectionMode(false);
    setIsTouchSelectionMode(false);
    setShowBulkDeleteModal(false);
    setSelectedMessageIds([]);
    setIsBulkActionRunning(true);

    try {
      const results = await Promise.all(messagesToDelete.map(async (message) => {
        try {
          const response = await removeMessage(message._id, scope);
          return response?.success && response.data
            ? {
                message,
                data: response.data,
                lastMessagePreview: response.lastMessagePreview,
              }
            : { message, error: response?.message || "Delete request failed." };
        } catch (error) {
          return { message, error };
        }
      }));

      const succeeded = results.filter((result) => result.data);
      const failed = results.filter((result) => !result.data);

      for (const result of succeeded) {
        if (scope === "everyone") {
          sendMessageChanged(socket, {
            messageId: result.message._id,
            chatId: selectedChat?._id,
            action: "delete-everyone",
          });
        }
        updateChatLastMessagePreview(result.lastMessagePreview);
      }

      if (scope === "me" && succeeded.length) {
        // Bulk requests run concurrently, so refresh once all deletions finish
        // to avoid applying an out-of-date per-request preview.
        await refreshCurrentChatPreview();
      }

      if (failed.length) {
        const failedMessages = failed
          .map((result) => result.message)
          .sort((a, b) => originalIndexes.get(String(a._id)) - originalIndexes.get(String(b._id)));

        // Restore only failed deletions, in their original positions.
        setAllMessages((previous) => {
          const restored = [...previous];
          for (const message of failedMessages) {
            const index = Math.max(0, Math.min(originalIndexes.get(String(message._id)), restored.length));
            restored.splice(index, 0, message);
          }
          return restored;
        });
        toast.error(
          `${succeeded.length} deleted, ${failed.length} could not be deleted. Failed messages were restored.`,
        );
        setSelectedMessageIds(failedMessages.map((item) => String(item._id)));
        setIsMessageSelectionMode(true);
        setIsTouchSelectionMode(wasTouchSelectionMode);
      } else {
        // Successful bulk deletion is silent; optimistic removal already updated the chat.
      }
    } catch (error) {
      logSafeClientError("Bulk message deletion", error);
      setAllMessages((previous) => {
        const existingIds = new Set(previous.map((item) => String(item._id)));
        const restored = [...previous];
        for (const message of messagesToDelete) {
          if (!existingIds.has(String(message._id))) {
            const index = Math.max(0, Math.min(originalIndexes.get(String(message._id)), restored.length));
            restored.splice(index, 0, message);
          }
        }
        return restored;
      });
      toast.error("Messages could not be deleted. They have been restored.");
    } finally {
      setIsBulkActionRunning(false);
    }
  };

  const handleBulkStar = async () => {
    if (!selectedMessages.length || isBulkActionRunning) return;
    const shouldStar = !allSelectedAreStarred;
    setIsBulkActionRunning(true);
    let updatedCount = 0;
    const failedMessages = [];
    try {
      for (const selectedMessage of selectedMessages) {
        if (!!selectedMessage.starred === shouldStar) { updatedCount += 1; continue; }
        const response = await toggleMessageStar(selectedMessage._id);
        if (!response?.success || !response.data) { failedMessages.push(selectedMessage); continue; }
        updatedCount += 1;
        setAllMessages((previous) => previous.map((item) => String(item._id) === String(selectedMessage._id) ? response.data : item));
        updateLastMessagePreview(response.data);
        sendMessageChanged(socket, { messageId: selectedMessage._id, chatId: selectedChat?._id, action: "star" });
      }
      if (failedMessages.length) {
        toast.error(`${failedMessages.length} messages could not be updated.`);
        setSelectedMessageIds(failedMessages.map((item) => String(item._id)));
        setIsMessageSelectionMode(true);
      } else {
        toast.success(shouldStar ? `${updatedCount} messages starred.` : `${updatedCount} messages unstarred.`);
        cancelMessageSelection();
      }
    } catch (error) {
      logSafeClientError("Bulk message starring", error);
      toast.error("Some stars could not be updated. Please try again.");
    } finally { setIsBulkActionRunning(false); }
  };

  const handleBulkCopy = async () => {
    const textToCopy = selectedMessages.map((item) => item.text?.trim()).filter(Boolean).join("\n");
    if (!textToCopy) { toast.error("There is no message text to copy."); return; }
    try {
      await navigator.clipboard.writeText(textToCopy);
      toast.success("Selected message text copied.");
      cancelMessageSelection();
    } catch { toast.error("Clipboard access is unavailable."); }
  };

  // MESSAGE INTERACTIONS
  const handleEditMessage = async (selectedMessage, nextText) => {
    const response = await updateMessage(selectedMessage._id, nextText);
    if (!response?.success || !response.data) {
      toast.error(response?.message || "Could not edit this message.");
      return;
    }
    setAllMessages((previous) => previous.map((item) =>
      String(item._id) === String(selectedMessage._id) ? response.data : item
    ));
    updateLastMessagePreview(response.data);
    sendMessageChanged(socket, { messageId: selectedMessage._id, chatId: selectedChat?._id, action: "edit" });
  };

  const handleDeleteMessage = async (selectedMessage, scope) => {
    const messageId = String(selectedMessage?._id || "");
    if (!messageId) return;
    const originalIndex = allMessages.findIndex((item) => String(item._id) === messageId);

    // Remove it from the conversation and its sidebar cache immediately. The
    // newest remaining item is the correct local preview for this user.
    const remainingMessages = allMessages.filter(
      (item) => String(item._id) !== messageId,
    );
    setAllMessages(remainingMessages);
    if (selectedChat?._id) {
      dispatch(setChatMessages({
        chatId: selectedChat._id,
        messages: remainingMessages,
      }));
    }

    try {
      const response = await removeMessage(selectedMessage._id, scope);
      if (!response?.success || !response.data) {
        setAllMessages((previous) => {
          if (previous.some((item) => String(item._id) === messageId)) return previous;
          const restored = [...previous];
          restored.splice(Math.max(0, Math.min(originalIndex, restored.length)), 0, selectedMessage);
          return restored;
        });
        toast.error(response?.message || "Could not delete this message. It has been restored.");
        return;
      }

      const responsePreview = response.lastMessagePreview;
      const responsePreviewHiddenForMe = responsePreview?.deletedFor?.some(
        (id) => String(id?._id || id) === String(user?._id),
      );
      const localVisiblePreview =
        remainingMessages[remainingMessages.length - 1] || null;

      // Never put a message hidden for this user back into the sidebar. The
      // server preview is preferred; the already-filtered conversation cache
      // is the safe fallback if the response still contains a hidden message.
      updateChatLastMessagePreview(
        responsePreviewHiddenForMe
          ? localVisiblePreview
          : responsePreview ?? localVisiblePreview,
      );
      if (scope === "everyone") {
        sendMessageChanged(socket, {
          messageId: selectedMessage._id,
          chatId: selectedChat?._id,
          action: "delete-everyone",
        });
        // Successful deletion is silent; the message has already disappeared optimistically.
      } else {
        // Successful deletion is silent; the message has already disappeared optimistically.
      }
    } catch (error) {
      logSafeClientError("Delete message", error);
      setAllMessages((previous) => {
        if (previous.some((item) => String(item._id) === messageId)) return previous;
        const restored = [...previous];
        restored.splice(Math.max(0, Math.min(originalIndex, restored.length)), 0, selectedMessage);
        return restored;
      });
      toast.error("Could not delete this message. It has been restored.");
    }
  };

  const handleStarMessage = async (selectedMessage) => {
    const response = await toggleMessageStar(selectedMessage._id);
    if (!response?.success || !response.data) {
      toast.error(response?.message || "Could not update this star.");
      return;
    }

    setAllMessages((previous) => previous.map((item) =>
      String(item._id) === String(selectedMessage._id) ? response.data : item
    ));
    updateLastMessagePreview(response.data);
    sendMessageChanged(socket, {
      messageId: selectedMessage._id,
      chatId: selectedChat?._id,
      action: "star",
    });
    toast.success(response.data.starred ? "Message starred." : "Message unstarred.");
  };

  const handleReactToMessage = async (selectedMessage, emoji) => {
    const response = await toggleMessageReaction(selectedMessage._id, emoji);
    if (!response?.success || !response.data) {
      toast.error(response?.message || (response?.status ? `Reaction request failed (HTTP ${response.status}).` : "Could not reach the Aetherion API."));
      return;
    }
    setAllMessages((previous) => previous.map((item) =>
      String(item._id) === String(selectedMessage._id) ? response.data : item
    ));
    updateLastMessagePreview(response.data);
    sendMessageChanged(socket, { messageId: selectedMessage._id, chatId: selectedChat?._id, action: "reaction" });
  };

  // REPLY
  const startReply = (selectedMessage) => {
    if (!selectedMessage || selectedMessage.deletedForEveryone) return;
    setReplyingTo(selectedMessage);

    requestAnimationFrame(() => {
      messageInputRef.current?.focus();
    });
  };

  const cancelReply = () => {
    setReplyingTo(null);

    messageInputRef.current?.focus();
  };

  const scrollToMessage = (messageId) => {
    if (!messageId) {
      return;
    }

    const targetMessage = messageRefs.current[String(messageId)];

    if (!targetMessage) {
      return;
    }

    clearTimeout(highlightTimeoutRef.current);

    setHighlightedMessageId(null);

    targetMessage.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setHighlightedMessageId(String(messageId));
      });
    });

    highlightTimeoutRef.current = setTimeout(() => {
      setHighlightedMessageId(null);
    }, 1200);
  };

  const mediaMessages = allMessages.filter(
    (currentMessage) =>
      (currentMessage.type === "image" ||
        currentMessage.type === "video" ||
        currentMessage.type === "gif") &&
      !!currentMessage.mediaUrl,
  );

  const openMediaViewer = (selectedMessage) => {
    if (!selectedMessage?._id) {
      return;
    }

    setMediaViewerMessageId(String(selectedMessage._id));
  };

  const closeMediaViewer = () => {
    setMediaViewerMessageId(null);
  };

  const mediaViewerIndex = mediaMessages.findIndex(
    (currentMessage) =>
      String(currentMessage._id) === String(mediaViewerMessageId),
  );

  // JUMP TO NEW MESSAGES
  const jumpToNewMessages = () => {
    scrollToBottom("smooth");
  };

  // REDUX CHAT UPDATES
  const updateChatInRedux = (updatedChat) => {
    if (!updatedChat) {
      return;
    }

    const existingChats = allChats || [];

    const updatedChats = [
      updatedChat,
      ...existingChats.filter(
        (chat) => String(chat._id) !== String(updatedChat._id),
      ),
    ];

    dispatch(setAllChats(updatedChats));
    dispatch(setSelectedChat(updatedChat));
  };

  const updateChatListOnly = (updatedChat) => {
    if (!updatedChat) {
      return;
    }

    const updatedChats = (allChats || []).map((chat) =>
      String(chat._id) === String(updatedChat._id) ? updatedChat : chat,
    );

    dispatch(setAllChats(updatedChats));
  };

  const updateLastMessagePreview = (updatedMessage, chatId = selectedChat?._id) => {
    const targetChat = (allChats || []).find(
      (chat) => String(chat._id) === String(chatId),
    );
    if (String(targetChat?.lastMessage?._id || targetChat?.lastMessage) !== String(updatedMessage?._id)) {
      return;
    }

    const updatedChat = { ...targetChat, lastMessage: updatedMessage };
    updateChatListOnly(updatedChat);
    if (String(selectedChat?._id) === String(chatId)) {
      dispatch(setSelectedChat(updatedChat));
    }
  };

  const updateChatLastMessagePreview = (
    previewMessage,
    chatId = selectedChat?._id,
  ) => {
    const targetChat = (allChats || []).find(
      (chat) => String(chat._id) === String(chatId),
    );
    if (!targetChat) return;

    const updatedChat = {
      ...targetChat,
      lastMessage: previewMessage || null,
    };
    updateChatListOnly(updatedChat);

    if (String(selectedChat?._id) === String(chatId)) {
      dispatch(setSelectedChat({
        ...selectedChat,
        lastMessage: previewMessage || null,
      }));
    }
  };

  const refreshCurrentChatPreview = async () => {
    try {
      const response = await getAllChats();
      if (!response?.success || !Array.isArray(response.data)) return;

      dispatch(setAllChats(response.data));
      const refreshedSelectedChat = response.data.find(
        (chat) => String(chat._id) === String(selectedChat?._id),
      );
      if (refreshedSelectedChat) {
        dispatch(setSelectedChat(refreshedSelectedChat));
      }
    } catch (error) {
      logSafeClientError("Refresh chat preview after deletion", error);
    }
  };

  const syncIncomingChat = (updatedChat) => {
    if (!updatedChat) {
      return;
    }

    const existingChats = allChats || [];

    const updatedChats = [
      updatedChat,
      ...existingChats.filter(
        (chat) => String(chat._id) !== String(updatedChat._id),
      ),
    ];

    dispatch(setAllChats(updatedChats));
  };

  const startVoiceRecording = async () => {
    if (!selectedChat?._id || message.trim() || isSending) return;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }

    const chatIdAtStart = String(selectedChat._id);
    const requestId = ++voiceRequestIdRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (
        requestId !== voiceRequestIdRef.current ||
        String(selectedChat?._id) !== chatIdAtStart
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const supportedMimeTypes = [
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const mimeType = supportedMimeTypes.find((candidate) =>
        MediaRecorder.isTypeSupported?.(candidate),
      );
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      voiceStreamRef.current = stream;
      voiceRecorderRef.current = recorder;
      voiceChunksRef.current = [];
      voiceDiscardOnStopRef.current = false;
      voiceRecordingStartedAtRef.current = Date.now();
      setVoiceRecordingSeconds(0);
      setVoicePreviewBlob(null);
      setVoicePreviewUrl(null);
      setVoiceRecordingStatus("recording");
      setShowMediaPicker(false);

      recorder.ondataavailable = (event) => {
        if (event.data?.size > 0) voiceChunksRef.current.push(event.data);
      };

      recorder.onerror = () => {
        resetVoiceDraft();
        toast.error("The microphone recording failed. Please try again.");
      };

      recorder.onstop = () => {
        const elapsedSeconds = Math.min(
          300,
          Math.max(1, Math.round((Date.now() - voiceRecordingStartedAtRef.current) / 1000)),
        );
        const recordedChunks = voiceChunksRef.current;
        const recordedType =
          recorder.mimeType ||
          recordedChunks.find((chunk) => chunk.type)?.type ||
          "audio/webm";
        const blob = new Blob(recordedChunks, { type: recordedType });

        voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        voiceRecorderRef.current = null;
        voiceChunksRef.current = [];
        voiceRecordingStartedAtRef.current = 0;

        if (voiceDiscardOnStopRef.current) {
          voiceDiscardOnStopRef.current = false;
          return;
        }

        if (!blob.size) {
          setVoiceRecordingStatus("idle");
          setVoiceRecordingSeconds(0);
          toast.error("No audio was captured. Check your microphone and try again.");
          return;
        }

        const previewUrl = URL.createObjectURL(blob);
        voicePreviewUrlRef.current = previewUrl;
        setVoicePreviewBlob(blob);
        setVoicePreviewUrl(previewUrl);
        setVoiceRecordingSeconds(elapsedSeconds);
        setVoiceRecordingStatus("preview");
      };

      recorder.start(250);
    } catch (error) {
      if (requestId !== voiceRequestIdRef.current) return;
      voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
      voiceStreamRef.current = null;
      voiceRecorderRef.current = null;
      voiceRecordingStartedAtRef.current = 0;
      setVoiceRecordingStatus("idle");
      setVoiceRecordingSeconds(0);
      logSafeClientError("Start voice recording", error);
      toast.error(
        error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError"
          ? "Allow microphone access to record a voice message."
          : "Unable to start the microphone. Please try again.",
      );
    }
  };

  const stopVoiceRecording = useCallback(() => {
    const recorder = voiceRecorderRef.current;
    if (!recorder || recorder.state !== "recording") return;

    setVoiceRecordingStatus("processing");
    try {
      recorder.stop();
    } catch (error) {
      logSafeClientError("Stop voice recording", error);
      resetVoiceDraft();
      toast.error("Unable to finish the voice recording.");
    }
  }, [resetVoiceDraft]);

  useEffect(() => {
    if (voiceRecordingStatus !== "recording") return undefined;

    const timer = window.setInterval(() => {
      const elapsed = Math.floor(
        (Date.now() - voiceRecordingStartedAtRef.current) / 1000,
      );
      setVoiceRecordingSeconds(Math.min(300, Math.max(0, elapsed)));
      if (elapsed >= 300) stopVoiceRecording();
    }, 250);

    return () => window.clearInterval(timer);
  }, [voiceRecordingStatus, stopVoiceRecording]);

  // SEND TEXT MESSAGE
  const sendMessage = async () => {
    const messageText = message.trim();

    if (!messageText || !selectedChat?._id) {
      return;
    }

    const chatId = selectedChat._id;
    const replyToId = replyingTo?._id || null;
    const temporaryMessageId = `temp-text-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const temporaryMessage = {
      _id: temporaryMessageId,
      chatId,
      sender: user._id,
      type: "text",
      text: messageText,
      replyTo: replyingTo || null,
      read: false,
      createdAt: new Date().toISOString(),
      isSending: true,
    };

    isNearBottomRef.current = true;

    // Show the message immediately and free the composer for the next message.
    setAllMessages((previousMessages) => [
      ...previousMessages,
      temporaryMessage,
    ]);

    setMessage("");
    setReplyingTo(null);

    clearTimeout(typingTimeout.current);

    sendStopTyping(socket, {
      sender: user._id,
      chatId,
      members: selectedChat.members.map((member) => String(member._id)),
    });

    if (messageInputRef.current) {
      messageInputRef.current.style.height = "48px";
      messageInputRef.current.focus();
    }

    setNewMessagesState(0, null);

    try {
      const response = await createMessage({
        chatId,
        text: messageText,
        replyTo: replyToId,
      });

      if (!response?.success || !response?.data) {
        setAllMessages((previousMessages) =>
          previousMessages.filter(
            (currentMessage) =>
              String(currentMessage._id) !== String(temporaryMessageId),
          ),
        );

        toast.error(response?.message || "Unable to send message.");

        return;
      }

      // Replace only this optimistic message when the server confirms it.
      setAllMessages((previousMessages) =>
        previousMessages.map((currentMessage) =>
          String(currentMessage._id) === String(temporaryMessageId)
            ? response.data
            : currentMessage,
        ),
      );

      emitSendMessage(socket, {
        message: response.data,
        chat: response.chat,
        members: selectedChat.members.map((member) => String(member._id)),
      });

      if (response?.chat) {
        updateChatInRedux(response.chat);
      }
    } catch (error) {
      logSafeClientError("Send message", error);

      setAllMessages((previousMessages) =>
        previousMessages.filter(
          (currentMessage) =>
            String(currentMessage._id) !== String(temporaryMessageId),
        ),
      );

      toast.error(
        error?.response?.data?.message || "Unable to send message.",
      );
    }
  };

  // SEND VOICE MESSAGE
  const sendVoiceMessage = async () => {
    if (!voicePreviewBlob || !selectedChat?._id) return;

    // Snapshot everything needed by this upload before clearing the composer.
    // Each voice note gets its own request, so later notes can be recorded and
    // queued while earlier audio is still uploading.
    const audioBlob = voicePreviewBlob;
    const chat = selectedChat;
    const chatId = chat._id;
    const members = chat.members.map((member) => String(member._id));
    const replyToId = replyingTo?._id || "";
    const replyPreview = replyingTo || null;
    const duration = Math.min(300, Math.max(1, Number(voiceRecordingSeconds) || 1));
    const temporaryMessageId = `temp-audio-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const localPreviewUrl = createTemporaryMediaUrl(audioBlob);
    const temporaryMessage = {
      _id: temporaryMessageId,
      chatId,
      sender: user._id,
      type: "audio",
      text: "",
      mediaUrl: localPreviewUrl,
      audioDuration: duration,
      replyTo: replyPreview,
      read: false,
      createdAt: new Date().toISOString(),
      isSending: true,
    };

    isNearBottomRef.current = true;
    setNewMessagesState(0, null);
    setAllMessages((previousMessages) => [...previousMessages, temporaryMessage]);

    // Clear the voice preview immediately. The user can start recording the
    // next note or type a text message without waiting for Cloudinary.
    setReplyingTo(null);
    resetVoiceDraft();

    try {
      const mimeType = (audioBlob.type || "audio/webm")
        .split(";", 1)[0]
        .trim()
        .toLowerCase();
      const extension = mimeType.includes("ogg")
        ? ".ogg"
        : mimeType.includes("mp4")
          ? ".m4a"
          : mimeType.includes("mpeg")
            ? ".mp3"
            : ".webm";
      const uploadBlob = audioBlob.type
        ? audioBlob
        : new Blob([audioBlob], { type: "audio/webm" });

      const formData = new FormData();
      formData.append("chatId", chatId);
      formData.append("type", "audio");
      formData.append("text", "");
      formData.append("audioDuration", String(duration));
      formData.append(
        "media",
        uploadBlob,
        `aetherion-voice-${Date.now()}${extension}`,
      );
      formData.append("replyTo", replyToId);

      const response = await createMediaMessage(formData);
      if (!response?.success || !response?.data) {
        throw new Error(response?.message || "Unable to send voice message.");
      }

      // Reconcile this specific optimistic bubble; other pending uploads stay
      // visible and keep their own local playback URLs.
      setAllMessages((previousMessages) =>
        previousMessages.map((currentMessage) =>
          String(currentMessage._id) === String(temporaryMessageId)
            ? response.data
            : currentMessage,
        ),
      );

      emitSendMessage(socket, {
        message: response.data,
        chat: response.chat,
        members,
      });

      if (response.chat) updateChatInRedux(response.chat);
      setNewMessagesState(0, null);
    } catch (error) {
      logSafeClientError("Send voice message", error, { chatId, type: "audio" });
      setAllMessages((previousMessages) =>
        previousMessages.filter(
          (currentMessage) =>
            String(currentMessage._id) !== String(temporaryMessageId),
        ),
      );
      toast.error(
        error?.response?.data?.message ||
          error?.message ||
          "Unable to send voice message.",
      );
    }
  };

  // SEND GIF
  const sendGifMessage = async (gif) => {
    if (!gif || !selectedChat?._id || isSending) {
      return;
    }

    const gifUrl = gif.images?.original?.url || gif.images?.fixed_width?.url;

    if (!gifUrl) {
      toast.error("Unable to send this GIF.");
      return;
    }

    isNearBottomRef.current = true;

    try {
      setIsSending(true);

      const response = await createMessage({
        chatId: selectedChat._id,
        type: "gif",
        text: "",
        mediaUrl: gifUrl,
        replyTo: replyingTo?._id || null,
      });

      if (!response?.success) {
        toast.error(response?.message || "Unable to send GIF.");
        return;
      }

      emitSendMessage(socket, {
        message: response.data,
        chat: response.chat,
        members: selectedChat.members.map((member) => String(member._id)),
      });

      setAllMessages((previousMessages) => [
        ...previousMessages,
        response.data,
      ]);

      if (response?.chat) {
        updateChatInRedux(response.chat);
      }

      setReplyingTo(null);

      setNewMessagesState(0, null);
    } catch (error) {
      logSafeClientError("Send GIF", error);

      toast.error(error.response?.data?.message || "Unable to send GIF.");
    } finally {
      setIsSending(false);
    }
  };

  // SEND CAMERA PHOTO
  const sendCameraPhoto = async (photoData) => {

    if (!photoData?.blob || !selectedChat?._id || isSending) {
      logSafeClientDiagnostic("Photo send skipped", {
        chatId: selectedChat?._id,
        hasBlob: !!photoData?.blob,
        isSending,
      });

      return false;
    }

    isNearBottomRef.current = true;

    const localPreviewUrl = createTemporaryMediaUrl(photoData.blob);

    const temporaryMessageId = `temp-image-${Date.now()}`;

    const mediaType =
      photoData.type === "gif" || photoData.blob.type === "image/gif"
        ? "gif"
        : "image";

    const temporaryMessage = {
      _id: temporaryMessageId,
      chatId: selectedChat._id,
      sender: user._id,
      type: mediaType,
      text: photoData.caption?.trim() || "",
      mediaUrl: localPreviewUrl,
      replyTo: replyingTo || null,
      read: false,
      createdAt: new Date().toISOString(),
      isUploading: true,
    };

    setAllMessages((previousMessages) => [
      ...previousMessages,
      temporaryMessage,
    ]);

    try {
      setIsSending(true);

      const formData = new FormData();

      const mediaType =
        photoData.type === "gif" || photoData.blob.type === "image/gif"
          ? "gif"
          : "image";

      formData.append("chatId", selectedChat._id);
      formData.append("type", mediaType);
      formData.append("text", photoData.caption?.trim() || "");

      const extension =
        photoData.blob.type === "image/gif"
          ? "gif"
          : photoData.blob.type === "image/png"
            ? "png"
            : photoData.blob.type === "image/webp"
              ? "webp"
              : "jpg";

      formData.append(
        "media",
        photoData.blob,
        `aetherion-${mediaType}-${Date.now()}.${extension}`,
      );

      formData.append("replyTo", replyingTo?._id || "");

      logSafeClientDiagnostic("Photo upload started", {
        chatId: selectedChat._id,
        type: mediaType,
      });

      const response = await createMediaMessage(formData);

      if (!response?.success) {
        setAllMessages((previousMessages) =>
          previousMessages.filter(
            (currentMessage) =>
              String(currentMessage._id) !== String(temporaryMessageId),
          ),
        );

        toast.error(response?.message || "Unable to send photo.");

        return false;
      }

      setAllMessages((previousMessages) =>
        previousMessages.map((currentMessage) =>
          String(currentMessage._id) === String(temporaryMessageId)
            ? response.data
            : currentMessage,
        ),
      );

      emitSendMessage(socket, {
        message: response.data,
        chat: response.chat,
        members: selectedChat.members.map((member) => String(member._id)),
      });

      if (response?.chat) {
        updateChatInRedux(response.chat);
      }

      setReplyingTo(null);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Send camera photo", error);

      setAllMessages((previousMessages) =>
        previousMessages.filter(
          (currentMessage) =>
            String(currentMessage._id) !== String(temporaryMessageId),
        ),
      );

      toast.error("Unable to send photo.");

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // SEND CAMERA VIDEO
  const startVideoProcessing = async (videoData) => {
    if (!videoData?.blob || !selectedChat?._id) {
      return null;
    }

    isNearBottomRef.current = true;

    const localPreviewUrl = createTemporaryMediaUrl(videoData.blob);

    const temporaryMessageId = `temp-video-${Date.now()}`;

    const temporaryMessage = {
      _id: temporaryMessageId,
      chatId: selectedChat._id,
      sender: user._id,
      type: "video",
      text: videoData.caption?.trim() || "",
      mediaUrl: localPreviewUrl,
      replyTo: replyingTo || null,
      read: false,
      createdAt: new Date().toISOString(),
      isUploading: true,
    };

    // Add to chat immediately.
    setAllMessages((previousMessages) => [
      ...previousMessages,
      temporaryMessage,
    ]);

    // We are the sender, so follow the message.
    isNearBottomRef.current = true;

    setNewMessagesState(0, null);

    return temporaryMessageId;
  };

  const sendCameraVideo = async (videoData) => {
    if (
      !videoData?.blob ||
      !videoData?.temporaryMessageId ||
      !selectedChat?._id
    ) {
      return false;
    }

    const temporaryMessageId =
      videoData.temporaryMessageId;

    try {

      setIsSending(true);

      const formData = new FormData();

      formData.append("chatId", selectedChat._id);
      formData.append("type", "video");
      formData.append(
        "text",
        videoData.caption?.trim() || "",
      );

      const videoBlobForUpload = getVideoBlobForUpload(videoData.blob);

      formData.append(
        "media",
        videoBlobForUpload,
        `aetherion-video-${Date.now()}${getVideoFileExtension(videoBlobForUpload)}`,
      );

      formData.append(
        "replyTo",
        replyingTo?._id || "",
      );

      logSafeClientDiagnostic("Video upload started", {
        chatId: selectedChat._id,
        type: "video",
      });

      const response = await createMediaMessage(formData);

      if (!response?.success) {

        setAllMessages((previousMessages) => {
          return previousMessages.filter(
            (currentMessage) =>
              String(currentMessage._id) !==
              String(temporaryMessageId),
          );
        });

        toast.error(
          response?.message ||
          "Unable to send video.",
        );

        return false;
      }

      setAllMessages((previousMessages) =>
        previousMessages.map((currentMessage) => {
          if (
            String(currentMessage._id) !==
            String(temporaryMessageId)
          ) {
            return currentMessage;
          }

          return response.data;
        }),
      );

      emitSendMessage(socket, {
        message: response.data,
        chat: response.chat,
        members: selectedChat.members.map(
          (member) => String(member._id),
        ),
      });

      if (response?.chat) {
        updateChatInRedux(response.chat);
      }

      setReplyingTo(null);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Send video", error);

      setAllMessages((previousMessages) => {
        return previousMessages.filter(
          (currentMessage) =>
            String(currentMessage._id) !==
            String(temporaryMessageId),
        );
      });

      toast.error(
        error?.response?.data?.message ||
        "Unable to send video.",
      );

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // SEND GALLERY MEDIA
  const sendGalleryMedia = async ({ items = [], caption = "" }) => {
    if (!items.length || !selectedChat?._id) {
      return false;
    }

    isNearBottomRef.current = true;

    const temporaryMessages = items.map((item, index) => {
      const temporaryMessageId = `temp-gallery-${Date.now()}-${index}`;
      const file = item.file;
      const mediaType = getMediaMessageType(file);

      return {
        _id: temporaryMessageId,
        chatId: selectedChat._id,
        sender: user._id,
        type: mediaType,
        text: index === 0 ? caption.trim() : "",
        mediaUrl: createTemporaryMediaUrl(file),
        replyTo: index === 0 ? replyingTo || null : null,
        read: false,
        createdAt: new Date().toISOString(),
        isUploading: true,

        // Keep the original file temporarily so we can upload it.
        _galleryFile: file,
      };
    });

    // SHOW ALL SELECTED MEDIA IN CHAT IMMEDIATELY
    setAllMessages((previousMessages) => [
      ...previousMessages,
      ...temporaryMessages,
    ]);

    setNewMessagesState(0, null);

    try {
      setIsSending(true);

      // Upload each selected item.
      for (let index = 0; index < temporaryMessages.length; index++) {
        const temporaryMessage = temporaryMessages[index];

        const file = temporaryMessage._galleryFile;

        if (!file) {
          continue;
        }

        const formData = new FormData();

        const mediaType = getMediaMessageType(file);

        formData.append("chatId", selectedChat._id);

        formData.append(
          "type",
          mediaType,
        );

        // Caption and reply only belong to the first item.
        formData.append(
          "text",
          index === 0 ? caption.trim() : "",
        );

        formData.append(
          "replyTo",
          index === 0
            ? replyingTo?._id || ""
            : "",
        );

        formData.append(
          "media",
          file,
          file.name ||
          `aetherion-gallery-${Date.now()}-${index}`,
        );

        logSafeClientDiagnostic("Gallery media upload started", {
          chatId: selectedChat._id,
          index,
          type: mediaType,
        });

        const response = await createMediaMessage(formData);

        if (!response?.success) {
          // Remove only the failed temporary message.
          setAllMessages((previousMessages) =>
            previousMessages.filter(
              (currentMessage) => {
                if (
                  String(currentMessage._id) ===
                  String(temporaryMessage._id)
                ) {
                  return false;
                }

                return true;
              },
            ),
          );

          toast.error(
            response?.message ||
            `Unable to send ${file.name || "media"}.`,
          );

          continue;
        }

        // Replace temporary loader message with real message.
        setAllMessages((previousMessages) =>
          previousMessages.map(
            (currentMessage) => {
              if (
                String(currentMessage._id) !==
                String(temporaryMessage._id)
              ) {
                return currentMessage;
              }

              return response.data;
            },
          ),
        );

        // Emit each successfully uploaded message.
        emitSendMessage(socket, {
          message: response.data,
          chat: response.chat,
          members: selectedChat.members.map(
            (member) => String(member._id),
          ),
        });

        if (response?.chat) {
          updateChatInRedux(response.chat);
        }
      }

      setReplyingTo(null);

      setNewMessagesState(0, null);

      return true;
    } catch (error) {
      logSafeClientError("Gallery send", error);

      toast.error(
        error?.response?.data?.message ||
        "Unable to send selected media.",
      );

      // Remove any remaining uploading messages.
      setAllMessages((previousMessages) =>
        previousMessages.filter((currentMessage) => {
          if (!currentMessage.isUploading) {
            return true;
          }

          const isGalleryTemporaryMessage =
            String(currentMessage._id).startsWith(
              "temp-gallery-",
            );

          if (!isGalleryTemporaryMessage) {
            return true;
          }

          return false;
        }),
      );

      return false;
    } finally {
      setIsSending(false);
    }
  };

  // FETCH MESSAGES
  const getMessages = async ({ chatId, requestId, signal }) => {
    const chatKey = String(chatId);
    const pendingSocketMessages = new Map();
    socketMessagesDuringFetchRef.current[chatKey] = pendingSocketMessages;
    messagesFetchingByChatRef.current.add(chatKey);

    const cachedEntry = messagesByChat?.[chatKey];

    if (cachedEntry) {
      // Keep cached content visible and position it immediately. The fresh
      // server history below is a background reconciliation, not a prerequisite
      // for showing the conversation at its correct scroll position.
      setAllMessages(cachedEntry.messages || []);
      setIsMessagesLoading(false);
    } else {
      setAllMessages([]);
      setIsMessagesLoading(true);
    }

    try {
      const response = await getAllMessages(chatId, { signal });

      // A cancelled/aborted request may resolve without a response body.
      if (!response) {
        return;
      }

      if (response?.success) {
        const mergedMessagesById = new Map();

        for (const currentMessage of response.data || []) {
          if (currentMessage?._id) {
            mergedMessagesById.set(String(currentMessage._id), currentMessage);
          }
        }

        // A message can arrive over Socket.IO after the server query has
        // started but before its HTTP response reaches the client. Preserve
        // those live events so the response cannot replace the actual latest
        // message with an older snapshot.
        for (const [messageId, socketMessage] of pendingSocketMessages) {
          if (!mergedMessagesById.has(messageId)) {
            mergedMessagesById.set(messageId, socketMessage);
          }
        }

        const messages = [...mergedMessagesById.values()].sort((first, second) => {
          const dateDifference =
            new Date(first.createdAt || 0).getTime() -
            new Date(second.createdAt || 0).getTime();

          if (dateDifference !== 0) {
            return dateDifference;
          }

          return String(first._id).localeCompare(String(second._id));
        });

        // Background refreshes may still populate their own chat cache,
        // but only the latest request may update the visible conversation.
        dispatch(
          setChatMessages({
            chatId,
            messages,
          }),
        );

        if (messageRequestIdRef.current === requestId) {
          setAllMessages(messages);
        }
      } else if (messageRequestIdRef.current === requestId) {
        toast.error(response?.message || "Unable to fetch messages.");
      }
    } catch (error) {
      if (messageRequestIdRef.current !== requestId) {
        return;
      }

      logSafeClientError("Get messages", error);
      toast.error("Unable to fetch messages.");
    } finally {
      if (socketMessagesDuringFetchRef.current[chatKey] === pendingSocketMessages) {
        delete socketMessagesDuringFetchRef.current[chatKey];
        messagesFetchingByChatRef.current.delete(chatKey);
      }

      if (messageRequestIdRef.current === requestId) {
        setIsMessagesLoading(false);
        setMessagesLoadedForChatId(chatKey);
        setMessagesReadyForInitialPositionChatId(chatKey);
      }
    }
  };

  // open contactPage for users
  const openSelectedUserProfile = () => {
    if (!selectedUser?._id) {
      return;
    }

    navigate(`/contact-profile/${selectedUser._id}`);
  };

  // TYPING
  const handleMessageChange = (event) => {
    const value = event.target.value;

    setMessage(value);

    if (!selectedChat?._id) {
      return;
    }

    sendTyping(socket, {
      sender: user._id,
      chatId: selectedChat._id,
      members: selectedChat.members.map((member) => String(member._id)),
    });

    clearTimeout(typingTimeout.current);

    typingTimeout.current = setTimeout(() => {
      sendStopTyping(socket, {
        sender: user._id,
        chatId: selectedChat._id,
        members: selectedChat.members.map((member) => String(member._id)),
      });
    }, 1000);

    const textarea = event.target;

    textarea.style.height = "auto";

    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  };

  const handleEmojiClick = (emojiData) => {
    setMessage((previousMessage) => previousMessage + emojiData.emoji);
  };

  const toggleMediaPicker = () => {
    setShowMediaPicker((previous) => !previous);

    if (!showMediaPicker) {
      messageInputRef.current?.blur();
    } else {
      requestAnimationFrame(() => {
        messageInputRef.current?.focus();
      });
    }
  };

  // RESET WHEN CHAT CHANGES
  useLayoutEffect(() => {
    hasInitialScrolledRef.current = false;
    isNearBottomRef.current = true;
    previousMessageCountRef.current = 0;
    isClearingUnreadRef.current = false;

    dividerVisibleRef.current = false;
    // firstNewMessageId is reset below, so a stale divider cannot render.

    initialUnreadCountRef.current = unreadMessageCount;

    const cachedMessages = selectedChat?._id
      ? messagesByChat?.[String(selectedChat._id)]?.messages
      : null;

    setAllMessages(Array.isArray(cachedMessages) ? cachedMessages : []);
    setIsMessagesLoading(!Array.isArray(cachedMessages));
    // A valid cache is enough to render and position the chat immediately.
    // The network refresh continues in the background.
    setMessagesReadyForInitialPositionChatId(
      Array.isArray(cachedMessages) ? String(selectedChat._id) : null,
    );
    setMessagesLoadedForChatId(null);
    setNewMessagesState(0, null);
    setReplyingTo(null);
  }, [selectedChat?._id]);

  // Keep the initial unread batch current while the history request is still
  // pending. New Socket.IO messages can update the selected chat's counter
  // before the first-position calculation runs.
  useLayoutEffect(() => {
    if (!hasInitialScrolledRef.current && selectedChat?._id) {
      initialUnreadCountRef.current = unreadMessageCount;
    }
  }, [selectedChat?._id, unreadMessageCount]);

  // LOAD CHAT
  useEffect(() => {
    const requestId = ++messageRequestIdRef.current;
    const controller = new AbortController();
    const chatId = selectedChat?._id;

    if (!chatId) {
      return () => {
        controller.abort();
      };
    }

    getMessages({
      chatId,
      requestId,
      signal: controller.signal,
    });

    return () => {
      controller.abort();
    };
  }, [selectedChat?._id]);

  // KEEP THE REDUX CACHE IN SYNC WITH THE ACTIVE CHAT
  useEffect(() => {
    if (!selectedChat?._id) {
      return;
    }

    // Do not turn the temporary empty state during an uncached chat switch
    // into a real cache entry. The network response owns that cache entry.
    if (isMessagesLoading && allMessages.length === 0) {
      return;
    }

    dispatch(
      setChatMessages({
        chatId: selectedChat._id,
        messages: allMessages,
      }),
    );
  }, [
    dispatch,
    selectedChat?._id,
    allMessages,
    isMessagesLoading,
  ]);

  useEffect(() => {
    if (
      isSending ||
      showMediaPicker ||
      showCameraModal ||
      showGalleryModal ||
      showDocumentModal
    ) {
      return;
    }

    if (!selectedChat?._id) {
      return;
    }

    requestAnimationFrame(() => {
      messageInputRef.current?.focus();
    });
  }, [
    isSending,
    selectedChat?._id,
    showMediaPicker,
    showCameraModal,
    showGalleryModal,
  ]);

  // INITIAL POSITION
  useLayoutEffect(() => {
    if (
      !selectedChat?._id ||
      messagesReadyForInitialPositionChatId !== String(selectedChat._id) ||
      hasInitialScrolledRef.current ||
      allMessages.length === 0
    ) {
      return;
    }

    // Run before paint so a cached conversation never flashes from its top
    // while the background network refresh is still in flight.
    const container = messagesContainerRef.current;

    if (!container) {
      return;
    }

    const initialUnreadCount = Number(initialUnreadCountRef.current) || 0;

    // NORMAL CHAT: No unread messages → go directly to bottom.
    if (initialUnreadCount <= 0) {
      scrollToBottom("auto");

      hasInitialScrolledRef.current = true;
      previousMessageCountRef.current = allMessages.length;
      isNearBottomRef.current = true;

      return;
    }

    // unreadMessageCount counts messages from the other participant, not
    // every item in the timeline. Find the oldest of the last N incoming
    // messages so outgoing messages interleaved between them cannot shift
    // the initial position into the middle of the unread batch.
    const incomingMessageIndexes = [];

    allMessages.forEach((currentMessage, index) => {
      const senderId =
        typeof currentMessage.sender === "object"
          ? currentMessage.sender?._id
          : currentMessage.sender;

      if (String(senderId) !== String(user?._id)) {
        incomingMessageIndexes.push(index);
      }
    });

    const firstUnreadIncomingOffset = Math.max(
      0,
      incomingMessageIndexes.length - initialUnreadCount,
    );
    const firstUnreadIndex =
      incomingMessageIndexes[firstUnreadIncomingOffset];

    const firstUnreadMessage =
      firstUnreadIndex === undefined
        ? null
        : allMessages[firstUnreadIndex];

    if (firstUnreadMessage?._id) {
      const firstUnreadElement =
        messageRefs.current[String(firstUnreadMessage._id)];

      dividerVisibleRef.current = true;
      setDividerVisible(true);

      setNewMessagesState(
        Math.min(initialUnreadCount, allMessages.length),
        String(firstUnreadMessage._id),
      );

      if (!scrollMessageToTop(firstUnreadElement)) {
        // The message list is already committed before this effect runs;
        // keep the initial-scroll guard open if its ref is unexpectedly
        // unavailable so the effect can retry on the next render.
        dividerVisibleRef.current = false;
        setDividerVisible(false);
        setNewMessagesState(0, null);
        return;
      }

      isNearBottomRef.current = false;
    } else {
      scrollToBottom("auto");
      isNearBottomRef.current = true;
    }

    hasInitialScrolledRef.current = true;
    previousMessageCountRef.current = allMessages.length;
  }, [selectedChat?._id, allMessages.length, messagesReadyForInitialPositionChatId]);

  // KEEP BOTTOM STABLE WHEN MEDIA LOADS
  useEffect(() => {
    if (
      !selectedChat?._id ||
      !hasInitialScrolledRef.current ||
      !isNearBottomRef.current
    ) {
      return;
    }

    const container = messagesContainerRef.current;

    if (!container) {
      return;
    }

    requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });
  }, [allMessages]);

  // Keep the latest end anchored while asynchronous media changes message
  // heights. Only follow when the user was already at the bottom; unread-first
  // positioning and manual history reading must remain undisturbed.
  useEffect(() => {
    const container = messagesContainerRef.current;
    const content = messagesContentRef.current;

    if (
      !selectedChat?._id ||
      !container ||
      !content ||
      typeof ResizeObserver === "undefined"
    ) {
      return undefined;
    }

    let frameId = null;

    const resizeObserver = new ResizeObserver(() => {
      if (!hasInitialScrolledRef.current || !isNearBottomRef.current) {
        return;
      }

      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }

      frameId = requestAnimationFrame(() => {
        frameId = null;

        // The observer can fire after a chat switch or after the user starts
        // scrolling upward. Re-check both before changing the scroll position.
        if (
          messagesContainerRef.current === container &&
          isNearBottomRef.current
        ) {
          container.scrollTop = container.scrollHeight;
        }
      });
    });

    resizeObserver.observe(content);

    return () => {
      resizeObserver.disconnect();

      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [selectedChat?._id]);

  // HANDLE NEW MESSAGES + SCROLLING
  useEffect(() => {
    if (!hasInitialScrolledRef.current) {
      return;
    }

    const currentMessageCount = allMessages.length;
    const previousMessageCount = previousMessageCountRef.current;

    if (currentMessageCount <= previousMessageCount) {
      previousMessageCountRef.current = currentMessageCount;

      return;
    }

    const newlyAddedMessages = allMessages.slice(previousMessageCount);

    previousMessageCountRef.current = currentMessageCount;

    const latestNewMessage = newlyAddedMessages[newlyAddedMessages.length - 1];

    if (!latestNewMessage) {
      return;
    }

    const latestSenderId =
      typeof latestNewMessage.sender === "object"
        ? latestNewMessage.sender?._id
        : latestNewMessage.sender;

    const isMyLatestMessage = String(latestSenderId) === String(user._id);

    if (isMyLatestMessage) {
      setNewMessagesState(0, null);

      isNearBottomRef.current = true;

      requestAnimationFrame(() => {
        scrollToBottom("smooth");
      });

      return;
    }

    if (isNearBottomRef.current) {
      requestAnimationFrame(() => {
        scrollToBottom("smooth");
      });

      clearUnreadMessages();

      return;
    }

    const incomingCount = newlyAddedMessages.length;

    setNewMessageCount((previousCount) => {
      const nextCount = previousCount + incomingCount;

      newMessageCountRef.current = nextCount;

      if (previousCount === 0) {
        const firstNewMessage = newlyAddedMessages[0];

        if (firstNewMessage?._id) {
          dividerVisibleRef.current = true;
          setDividerVisible(true);

          setFirstNewMessageId(String(firstNewMessage._id));
        }
      }

      return nextCount;
    });
  }, [allMessages, user?._id]);

  // SOCKET: RECEIVE MESSAGE
  useEffect(() => {
    const handleReceiveMessage = (data) => {
      if (!data?.message) {
        return;
      }

      const incomingChatId = String(data.message.chatId);
      const activeChatId = String(selectedChat?._id || "");

      if (messagesFetchingByChatRef.current.has(incomingChatId)) {
        const pendingMessages =
          socketMessagesDuringFetchRef.current[incomingChatId];

        if (pendingMessages && data.message?._id) {
          pendingMessages.set(String(data.message._id), data.message);
        }
      }

      if (incomingChatId !== activeChatId) {
        syncIncomingChat(data.chat);
        return;
      }

      setAllMessages((previousMessages) => {
        const alreadyExists = previousMessages.some(
          (currentMessage) =>
            String(currentMessage._id) === String(data.message._id),
        );

        if (alreadyExists) {
          return previousMessages;
        }

        return [...previousMessages, data.message];
      });

      if (data.chat) {
        updateChatInRedux(data.chat);
      }
    };

    return registerSocketListeners(socket, {
      onReceiveMessage: handleReceiveMessage,
    });
  }, [socket, selectedChat?._id]);

  // SOCKET: MESSAGE EDIT / DELETE / REACTION
  useEffect(() => {
    const handleMessageChanged = (data) => {
      if (!data?.message?._id || !data.chatId) return;
      if (String(data.chatId) === String(selectedChat?._id)) {
        setAllMessages((previous) => previous.map((item) =>
          String(item._id) === String(data.message._id) ? data.message : item
        ));
        updateLastMessagePreview(data.message);
      }
    };
    return registerSocketListeners(socket, { onMessageChanged: handleMessageChanged });
  }, [socket, selectedChat?._id]);

  // SOCKET: MESSAGES READ
  useEffect(() => {
    const handleMessagesRead = (data) => {
      if (String(data.chatId) !== String(selectedChat?._id)) {
        return;
      }

      setAllMessages((previousMessages) =>
        previousMessages.map((currentMessage) => {
          const senderId =
            typeof currentMessage.sender === "object"
              ? currentMessage.sender?._id
              : currentMessage.sender;

          if (String(senderId) === String(user._id)) {
            return {
              ...currentMessage,
              read: true,
            };
          }

          return currentMessage;
        }),
      );
    };

    return registerSocketListeners(socket, {
      onMessagesRead: handleMessagesRead,
    });
  }, [socket, selectedChat?._id, user?._id]);

  // SOCKET: POLL UPDATED
  useEffect(() => {
    const handlePollUpdated = (
      data,
    ) => {
      if (
        !data?.poll?._id ||
        String(data.chatId) !==
        String(selectedChat?._id)
      ) {
        return;
      }

      setAllMessages(
        (previousMessages) =>
          previousMessages.map(
            (currentMessage) => {
              if (
                String(
                  currentMessage.poll?._id,
                ) !==
                String(
                  data.poll._id,
                )
              ) {
                return currentMessage;
              }

              return {
                ...currentMessage,
                poll: data.poll,
              };
            },
          ),
      );
    };

    return registerSocketListeners(
      socket,
      {
        onPollUpdated:
          handlePollUpdated,
      },
    );
  }, [
    socket,
    selectedChat?._id,
  ]);

  // CLEANUP
  useEffect(() => {
    return () => {
      clearTimeout(typingTimeout.current);
      clearTimeout(highlightTimeoutRef.current);

      if (selectedChat?._id) {
        sendStopTyping(socket, {
          sender: user._id,
          chatId: selectedChat._id,
          members: selectedChat.members.map((member) => String(member._id)),
        });
      }

      dividerVisibleRef.current = false;
      setDividerVisible(false);
      newMessageCountRef.current = 0;
    };
  }, [selectedChat?._id, socket, user?._id]);

  if (!selectedChat) {
    return null;
  }

  return (
    <div className="aetherion-chat-panel flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border bg-[#FFFFFF] px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
      {/* CHAT HEADER */}
      {isTouchSelectionMode ? (
        <div className="aetherion-chat-header mb-4 flex h-[58px] shrink-0 items-center justify-between border-b border-[var(--home-border)] px-2 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={cancelMessageSelection}
              disabled={isBulkActionRunning}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40"
              aria-label="Exit message selection"
              title="Back to chat"
            >
              <FiArrowLeft className="text-xl" />
            </button>
            <span className="text-base font-semibold tabular-nums text-[var(--home-text)]">
              {selectedMessageIds.length}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => selectedMessages.length === 1 && startReply(selectedMessages[0])}
              disabled={isBulkActionRunning || selectedMessages.length !== 1 || !!selectedMessages[0]?.deletedForEveryone}
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-30"
              aria-label="Reply to selected message"
              title="Reply"
            >
              <FiCornerUpLeft className="text-lg" />
            </button>
            <button
              type="button"
              onClick={openForwardModal}
              disabled={isBulkActionRunning || !selectedMessages.length}
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-30"
              aria-label="Forward selected messages"
              title="Forward"
            >
              <FiShare2 className="text-lg" />
            </button>
            <button
              type="button"
              onClick={handleBulkStar}
              disabled={isBulkActionRunning}
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-30"
              aria-label={allSelectedAreStarred ? "Unstar selected messages" : "Star selected messages"}
              title={allSelectedAreStarred ? "Unstar" : "Star"}
            >
              <FiStar className="text-lg" />
            </button>
            <button
              type="button"
              onClick={() => setShowBulkDeleteModal(true)}
              disabled={isBulkActionRunning}
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-30"
              aria-label="Delete selected messages"
              title="Delete"
            >
              <FiTrash2 className="text-lg" />
            </button>
            <button
              type="button"
              onClick={handleBulkCopy}
              disabled={isBulkActionRunning || !selectedMessages.some((item) => item.text?.trim())}
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-30"
              aria-label="Copy selected messages"
              title="Copy"
            >
              <FiCopy className="text-lg" />
            </button>
          </div>
        </div>
      ) : (
        <div className="aetherion-chat-header mb-4 flex shrink-0 items-center border-b border-[#E5E5E5] px-2 py-3 sm:mb-5 sm:px-4">
          {/* BACK */}
          <button
            type="button"
            onClick={leaveChat}
            className="aetherion-button mr-3 h-9 w-9 shrink-0 text-base md:hidden"
            aria-label="Back to chats"
          >
            <span><FiArrowLeft /></span>
          </button>

          {/* CONTACT PROFILE */}
          <button
            type="button"
            onClick={openSelectedUserProfile}
            disabled={!selectedUser?._id}
            className="aetherion-chat-contact group flex min-w-0 flex-1 items-center justify-start gap-3 rounded-xl px-2 py-1.5 text-left transition disabled:cursor-default disabled:hover:bg-transparent"
            aria-label={selectedUser ? `View ${selectedUser.firstName} ${selectedUser.lastName}'s profile` : "View contact profile"}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-[#171717] transition group-hover:text-[#171717]">
                {selectedUser ? `${selectedUser.firstName} ${selectedUser.lastName}` : "Chat"}
              </p>
              {selectedUser && selectedUser.publicPresenceStatus !== PRESENCE_STATUS.AUTOMATIC ? (
                <p className="flex items-center justify-start gap-1 text-xs text-[#737373]">
                  <PresenceIcon status={effectivePresenceStatus} size="small" />
                  <span>
                    {effectivePresenceStatus === PRESENCE_STATUS.ONLINE && "Online"}
                    {effectivePresenceStatus === PRESENCE_STATUS.OFF_PLANET && "Off Planet"}
                    {effectivePresenceStatus === PRESENCE_STATUS.IDLE && "Idle"}
                    {effectivePresenceStatus === PRESENCE_STATUS.DND && "DND"}
                  </span>
                </p>
              ) : (
                <p className="flex items-center justify-end gap-1 text-xs text-[#737373]">
                  {selectedUserPresence?.online && <PresenceIcon status={PRESENCE_STATUS.ONLINE} size="small" />}
                  {selectedUserPresence?.online ? "online" : formatLastSeen(selectedUserLastSeen)}
                </p>
              )}
              {isTyping && <p className="text-left text-xs text-[#737373]">typing...</p>}
            </div>
            {selectedUser && (
              <div className="relative z-0 shrink-0">
                <Avatar
                  profilePic={selectedUser.profilePic}
                  initials={[(selectedUser.firstName || "").trim().charAt(0), (selectedUser.lastName || "").trim().charAt(0)].filter(Boolean).join("").toUpperCase()}
                  alt={`${selectedUser.firstName} ${selectedUser.lastName}`}
                  decoration={selectedUser.avatarDecoration}
                  size="sm"
                  avatarClassName="bg-[#E5E5E5] text-[#FFFFFF] font-bold transition duration-200 group-hover:scale-[1.04]"
                />
                <div className="absolute -bottom-0.5 -right-0.5 z-20 flex h-4 w-4 items-center justify-center">
                  <PresenceIcon status={effectivePresenceStatus} size="small" />
                </div>
              </div>
            )}
          </button>
        </div>
      )}

      {/* CHAT MESSAGES */}
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="aetherion-messages-scroll scrollbar-aetherion-light min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-1 py-3 sm:px-2"
      >
        <div
          ref={messagesContentRef}
          className="flex min-h-full min-w-0 flex-col gap-2"
        >
          {/* EMPTY CHAT */}
          {isMessagesLoading && allMessages.length === 0 && (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm text-[#737373]">Loading messages...</p>
            </div>
          )}

          {!isMessagesLoading && allMessages.length === 0 && (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-sm text-[#737373]">No messages yet.</p>
            </div>
          )}

          {/* MESSAGES */}
          {allMessages.map((currentMessage, index) => {
            const previousMessage = allMessages[index - 1];

            const senderId =
              typeof currentMessage.sender === "object"
                ? currentMessage.sender?._id
                : currentMessage.sender;

            const isMyMessage = String(senderId) === String(user._id);

            const showDate = shouldShowDateSeparator(
              currentMessage,
              previousMessage,
            );

            const showNewMessagesDivider =
              dividerVisible &&
              firstNewMessageId &&
              String(currentMessage._id) === String(firstNewMessageId);

            return (
              <div
                key={currentMessage._id}
                ref={(element) => {
                  if (element) {
                    messageRefs.current[String(currentMessage._id)] = element;
                  } else {
                    delete messageRefs.current[String(currentMessage._id)];
                  }
                }}
                className={
                  highlightedMessageId === String(currentMessage._id)
                    ? "reply-target"
                    : ""
                }
              >
                {/* NEW MESSAGE DIVIDER */}
                {showNewMessagesDivider && (
                  <NewMessageDivider
                    count={newMessageCount}
                    onClick={jumpToNewMessages}
                  />
                )}

                {/* DATE */}
                {showDate && (
                  <DateSeparator
                    label={formatDateLabel(currentMessage.createdAt)}
                  />
                )}

                {/* MESSAGE */}
                <MessageBubble
                  message={currentMessage}
                  isMyMessage={isMyMessage}
                  activeMessageActionsId={activeMessageActionsId}
                  setActiveMessageActionsId={setActiveMessageActionsId}
                  onSelectMessages={startMessageSelection}
                  onForward={openForwardModalForMessage}
                  selectionMode={isMessageSelectionMode}
                  isSelected={selectedMessageIds.includes(String(currentMessage._id))}
                  onToggleSelection={toggleMessageSelection}
                  onReply={startReply}
                  onReplyClick={scrollToMessage}
                  onEdit={handleEditMessage}
                  onDelete={handleDeleteMessage}
                  onReact={handleReactToMessage}
                  onStar={handleStarMessage}
                  onMediaClick={openMediaViewer}
                  onPollVote={handlePollVote}
                  onChat={handleContactChat}
                  isHighlighted={
                    highlightedMessageId ===
                    String(currentMessage._id)
                  }
                  currentUserId={user._id}
                  otherUserName={
                    selectedUser
                      ? `${selectedUser.firstName} ${selectedUser.lastName}`
                      : "User"
                  }
                />
              </div>
            );
          })}

          {showScrollToBottom && (
            <div className="pointer-events-none sticky bottom-3 z-20 flex justify-end px-2">
              <button
                type="button"
                onClick={jumpToNewMessages}
                aria-label={
                  newMessageCount > 0
                    ? `Jump to latest messages, ${newMessageCount} new messages`
                    : "Jump to latest messages"
                }
                className="pointer-events-auto relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full backdrop-blur-md transition-all duration-200 hover:bg-[#F5F5F5] active:scale-90"
              >
                {/* SCROLL ICON */}
                <img
                  src="/images/scroll-down-icon.png"
                  alt="scroll down icon"
                  draggable="false"
                  className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />

                {/* NUMBER IN THE OPENING OF THE CIRCLE */}
                {newMessageCount > 0 && (
                  <span className="pointer-events-none absolute left-[7px] top-1/4 z-10 flex -translate-y-1/2 items-center justify-center text-[13px] font-bold leading-none text-[#ffffff] drop-shadow-[0_1px_5px_rgba(0,0,0,0.55)]">
                    {newMessageCount > 99 ? "99+" : newMessageCount}
                  </span>
                )}

                {/* SUBTLE SHINE */}
                <span
                  className="pointer-events-none absolute -left-8 top-0 h-full w-5 rotate-[20deg] bg-white/20 blur-md transition-transform duration-700 group-hover:translate-x-24"
                  aria-hidden="true"
                />

                {/* SMALL INNER GLOW */}
                <span
                  className="pointer-events-none absolute inset-[3px] rounded-full border border-white/[0.035]"
                  aria-hidden="true"
                />
              </button>
            </div>
          )}

          {/* TYPING INDICATOR */}
          {isTyping && (
            <div className="flex justify-start">
              <div className="max-w-fit rounded-2xl bg-[#F5F5F5] px-3 py-2 shadow-sm transition-all duration-200">
                <div className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#171717]" />

                  <span
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#171717]"
                    style={{
                      animationDelay: "0.15s",
                    }}
                  />

                  <span
                    className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#171717]"
                    style={{
                      animationDelay: "0.3s",
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {isMessageSelectionMode && !isTouchSelectionMode && (
        <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--home-border)] bg-[var(--home-surface)] px-3 py-2.5 shadow-sm">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-sm font-semibold tabular-nums text-[var(--home-text)]">{selectedMessageIds.length}/20 selected</span>
            <span className="hidden text-xs text-[var(--home-muted)] sm:inline">Choose messages using the circles beside them</span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button type="button" onClick={handleBulkCopy} disabled={isBulkActionRunning || !selectedMessages.some((item) => item.text?.trim())} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40" title="Copy selected text"><FiCopy /> <span className="hidden sm:inline">Copy</span></button>
            <button type="button" onClick={openForwardModal} disabled={isBulkActionRunning || !selectedMessages.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40" title="Forward selected messages"><FiShare2 /> <span className="hidden sm:inline">Forward</span></button>
            <button type="button" onClick={handleBulkStar} disabled={isBulkActionRunning} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40" title={allSelectedAreStarred ? "Unstar selected" : "Star selected"}><FiStar /> <span className="hidden sm:inline">{allSelectedAreStarred ? "Unstar" : "Star"}</span></button>
            <button type="button" onClick={() => handleBulkDelete("me")} disabled={isBulkActionRunning} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-500/[0.07] disabled:opacity-40" title="Delete selected for me"><FiTrash2 /> <span className="hidden sm:inline">Delete for me</span></button>
            <button type="button" onClick={() => handleBulkDelete("everyone")} disabled={isBulkActionRunning || !canDeleteSelectedForEveryone} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-500/[0.07] disabled:cursor-not-allowed disabled:opacity-35" title={!canDeleteSelectedForEveryone ? "Select only your own messages to delete for everyone" : "Delete selected for everyone"}><FiTrash2 /> <span className="hidden sm:inline">Everyone</span></button>
            <button type="button" onClick={cancelMessageSelection} disabled={isBulkActionRunning} className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--home-muted)] transition hover:bg-[var(--home-hover)] hover:text-[var(--home-text)] disabled:opacity-40" aria-label="Cancel selection" title="Cancel selection"><FiX /></button>
          </div>
        </div>
      )}

      <ForwardMessagesModal
        isOpen={showForwardModal}
        users={allUsers || []}
        currentUserId={user?._id}
        messageCount={selectedMessages.length}
        onClose={closeForwardModal}
        onSend={handleForwardMessages}
      />

      {showBulkDeleteModal && isTouchSelectionMode && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-black/45 px-5 py-6 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowBulkDeleteModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-delete-title"
            className="w-full max-w-[320px] overflow-hidden rounded-2xl border border-[var(--home-border)] bg-[var(--home-surface)] p-4 shadow-[0_24px_80px_rgba(0,0,0,0.28)]"
          >
            <div className="mb-3 text-center">
              <h2 id="bulk-delete-title" className="text-base font-semibold text-[var(--home-text)]">Delete {selectedMessageIds.length} {selectedMessageIds.length === 1 ? "message" : "messages"}?</h2>
              <p className="mt-1 text-xs text-[var(--home-muted)]">Choose who should no longer see the selected messages.</p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => { setShowBulkDeleteModal(false); handleBulkDelete("me"); }}
                disabled={isBulkActionRunning}
                className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--home-border)] bg-[var(--home-raised)] px-4 text-sm font-medium text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:opacity-40"
              >
                Delete for me
              </button>
              <button
                type="button"
                onClick={() => { setShowBulkDeleteModal(false); handleBulkDelete("everyone"); }}
                disabled={isBulkActionRunning || !canDeleteSelectedForEveryone}
                className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--home-border)] bg-[var(--home-raised)] px-4 text-sm font-medium text-[var(--home-text)] transition hover:bg-[var(--home-hover)] disabled:cursor-not-allowed disabled:opacity-35"
              >
                Delete for everyone
              </button>
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                disabled={isBulkActionRunning}
                className="flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-medium text-[var(--home-muted)] transition hover:bg-[var(--home-hover)] disabled:opacity-40"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MESSAGE INPUT */}
      <div className="relative z-30 mt-4 shrink-0 sm:mt-5">
        {replyingTo && (
          <div className="mb-2 w-full">
            <ReplyPreview
              message={replyingTo}
              isMyMessage={
                String(replyingTo?.sender?._id || replyingTo?.sender) ===
                String(user._id)
              }
              otherUserName={
                selectedUser
                  ? `${selectedUser.firstName} ${selectedUser.lastName}`
                  : "User"
              }
              onCancel={cancelReply}
            />
          </div>
        )}

        <div className="relative">
          <div className="relative flex items-end gap-2 sm:gap-3">
            {/* EMOJI / GIF / STICKER */}
            <button
              type="button"
              onClick={toggleMediaPicker}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[#737373] transition hover:text-[#171717] active:scale-95"
              aria-label={
                showMediaPicker ? "Show keyboard" : "Open emojis and media"
              }
            >
              {showMediaPicker ? (
                <MdKeyboard className="text-xl" />
              ) : (
                <FiSmile className="text-xl" />
              )}
            </button>

            {/* COMPOSER */}
            <MessageComposer
              message={message}
              messageInputRef={messageInputRef}
              isSending={isSending}
              onMessageChange={handleMessageChange}
              onSendMessage={sendMessage}
              onCamera={openCamera}
              onGallery={openGallery}
              onDocument={openDocument}
              onPoll={openPoll}
              onLocation={openLocation}
              onContact={openContacts}
              voiceRecordingStatus={voiceRecordingStatus}
              voiceRecordingSeconds={voiceRecordingSeconds}
              voicePreviewUrl={voicePreviewUrl}
              isVoiceUploading={isSending && voiceRecordingStatus === "preview"}
              onCancelVoiceDraft={resetVoiceDraft}
            />

            {/* CAMERA */}
            <CameraModal
              isOpen={showCameraModal}
              onClose={closeCamera}
              onGallery={openGallery}
              recipientName={
                selectedUser
                  ? `${selectedUser.firstName} ${selectedUser.lastName}`
                  : "User"
              }
              onPhotoCaptured={sendCameraPhoto}
              onVideoCaptured={sendCameraVideo}
              onVideoProcessingStart={startVideoProcessing}
            />

            {/* GALLERY */}
            <GalleryModal
              isOpen={showGalleryModal}
              onClose={closeGallery}
              onSend={sendGalleryMedia}
              source="chat"
            />

            {/* DOCUMENT */}
            <DocumentModal
              isOpen={showDocumentModal}
              onClose={closeDocument}
              onSend={handleSendDocuments}
              source="chat"
            />

            {/* POLL */}
            <PollModal
              isOpen={showPollModal}
              onClose={closePoll}
              onSend={handleCreatePoll}
            />

            {/* LOCATION */}
            <LocationModal
              isOpen={showLocationModal}
              onClose={closeLocation}
              onSend={handleSendLocation}
              isSending={isSending}
            />

            {/* CONTACTS */}
            <ContactsModal
              isOpen={showContactsModal}
              onClose={closeContacts}
              contacts={contactUsers}
              onSend={handleSendContacts}
            />

            {mediaViewerMessageId && mediaViewerIndex >= 0 ? (
              <MediaViewer
                mediaItems={mediaMessages}
                initialIndex={mediaViewerIndex}
                onClose={closeMediaViewer}
                onReply={startReply}
                onSendEditedPhoto={sendCameraPhoto}
                onSendEditedVideo={sendCameraVideo}
                onVideoProcessingStart={startVideoProcessing}
                currentUser={user}
                otherUser={selectedChat?.members?.find(
                  (member) => String(member._id) !== String(user?._id),
                )}
              />
            ) : null}

            {/* SEND TEXT OR RECORD / SEND VOICE */}
            {message.trim() ? (
              <button
                type="button"
                onClick={sendMessage}
                disabled={isSending}
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#171717] text-[#FFFFFF] transition hover:bg-[#333333] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Send message"
              >
                <FaPaperPlane className="ml-0.5 text-xl" />
              </button>
            ) : voiceRecordingStatus === "idle" ? (
              <button
                type="button"
                onClick={startVoiceRecording}
                disabled={isSending}
                className="aetherion-voice-action aetherion-voice-record flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#171717] text-[#FFFFFF] transition hover:bg-[#333333] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Record voice message"
                title="Record voice message"
              >
                <FiMic className="text-xl" />
              </button>
            ) : voiceRecordingStatus === "recording" ? (
              <button
                type="button"
                onClick={stopVoiceRecording}
                className="aetherion-voice-action aetherion-voice-stop flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-600 text-white transition hover:bg-red-700 active:scale-95"
                aria-label="Stop voice recording"
                title="Stop recording"
              >
                <FiSquare className="text-lg" />
              </button>
            ) : voiceRecordingStatus === "processing" ? (
              <button
                type="button"
                disabled
                className="aetherion-voice-action aetherion-voice-processing flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#171717] text-white opacity-50"
                aria-label="Preparing voice message"
              >
                <FiSquare className="animate-pulse text-lg" />
              </button>
            ) : (
              <button
                type="button"
                onClick={sendVoiceMessage}
                disabled={isSending || !voicePreviewBlob}
                className="aetherion-voice-action aetherion-voice-send flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#171717] text-[#FFFFFF] transition hover:bg-[#333333] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={isSending ? "Sending voice message" : "Send voice message"}
                title="Send voice message"
              >
                <FaPaperPlane className="ml-0.5 text-xl" />
              </button>
            )}
          </div>

          {/* MEDIA PICKER */}
          <div className="mt-2 md:relative">
            <MessageMediaPicker
              isOpen={showMediaPicker}
              onClose={() => setShowMediaPicker(false)}
              onEmojiClick={handleEmojiClick}
              onGifClick={sendGifMessage}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chat;
