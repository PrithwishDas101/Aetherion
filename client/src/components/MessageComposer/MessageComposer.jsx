import React, { useEffect, useState } from "react";
import { FiTrash2, FiX } from "react-icons/fi";
import VoiceMessagePlayer from "../VoiceMessagePlayer.jsx";

import MessageAttachmentButton from "./MessageAttachmentButton.jsx";
import MessageCameraButton from "./MessageCameraButton.jsx";
import AttachmentPanel from "./AttachmentPanel.jsx";

const MessageComposer = ({
  message,
  messageInputRef,
  isSending,
  onMessageChange,
  onSendMessage,
  onCamera,
  onGallery,
  onDocument,
  onPoll,
  onLocation,
  onContact,
  voiceRecordingStatus = "idle",
  voiceRecordingSeconds = 0,
  voicePreviewUrl = null,
  isVoiceUploading = false,
  onCancelVoiceDraft,
}) => {
  const [showAttachmentPanel, setShowAttachmentPanel] = useState(false);

  useEffect(() => {
    if (voiceRecordingStatus !== "idle") setShowAttachmentPanel(false);
  }, [voiceRecordingStatus]);

  const toggleAttachmentPanel = () => {
    setShowAttachmentPanel((previous) => !previous);
  };

  const handleCamera = () => {
    setShowAttachmentPanel(false);
    onCamera?.();
  };

  const handleGallery = () => {
    setShowAttachmentPanel(false);
    onGallery?.();
  };

  const handleDocument = () => {
    setShowAttachmentPanel(false);
    onDocument?.();
  };

  const handlePoll = () => {
    setShowAttachmentPanel(false);
    onPoll?.();
  };

  const handleLocation = () => {
    setShowAttachmentPanel(false);
    onLocation?.();
  };

  const handleContact = () => {
    setShowAttachmentPanel(false);
    onContact?.();
  };

  const handleKeyDown = (event) => {
    if (event.key !== "Enter" || event.shiftKey) {
      return;
    }

    event.preventDefault();

    if (!message.trim()) {
      return;
    }

    onSendMessage?.();
  };

  return (
    <div className="aetherion-message-composer relative flex min-w-0 flex-1 items-end">
      <div className="aetherion-composer-shell flex min-w-0 flex-1 items-end gap-1.5 rounded-2xl border border-[#E5E5E5] bg-[#F7F7F5] px-2 transition focus-within:border-[#171717]/50">
        {voiceRecordingStatus === "recording" || voiceRecordingStatus === "processing" ? (
          <div className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-2 sm:px-3" role="status" aria-live="polite">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-50" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-[#171717]">
              {voiceRecordingStatus === "processing" ? "Preparing voice message..." : "Recording voice message"}
            </span>
            <span className="shrink-0 text-xs font-medium tabular-nums text-[#737373]">
              {Math.floor(voiceRecordingSeconds / 60)}:{String(voiceRecordingSeconds % 60).padStart(2, "0")}
            </span>
            <button
              type="button"
              onClick={onCancelVoiceDraft}
              disabled={voiceRecordingStatus === "processing"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#737373] transition hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40"
              aria-label="Cancel voice recording"
              title="Cancel recording"
            >
              <FiX className="text-lg" />
            </button>
          </div>
        ) : voiceRecordingStatus === "preview" && voicePreviewUrl ? (
          <div className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-1">
            <VoiceMessagePlayer src={voicePreviewUrl} audioDuration={voiceRecordingSeconds} isMyMessage />
            <button
              type="button"
              onClick={onCancelVoiceDraft}
              disabled={isVoiceUploading}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#737373] transition hover:bg-red-500/10 hover:text-red-600 disabled:opacity-40"
              aria-label="Discard voice message"
              title="Discard voice message"
            >
              <FiTrash2 className="text-lg" />
            </button>
          </div>
        ) : (
          <textarea
            ref={messageInputRef}
            value={message}
            onChange={onMessageChange}
            onKeyDown={handleKeyDown}
            placeholder="Message"
            rows="1"
            className="scrollbar-aetherion-light min-h-12 max-h-[120px] min-w-0 flex-1 resize-none overflow-x-hidden overflow-y-auto bg-transparent px-2 py-3 text-sm leading-5 text-[#171717] outline-none placeholder:text-[#737373] sm:px-3"
          />
        )}

        {/* ATTACHMENT BUTTON + PANEL */}
        {voiceRecordingStatus === "idle" ? (
          <>
            <div className="relative shrink-0">
              <MessageAttachmentButton onClick={toggleAttachmentPanel} />

              <AttachmentPanel
                isOpen={showAttachmentPanel}
                onCamera={handleCamera}
                onGallery={handleGallery}
                onDocument={handleDocument}
                onPoll={handlePoll}
                onLocation={handleLocation}
                onContact={handleContact}
              />
            </div>

            {/* CAMERA BUTTON */}
            <MessageCameraButton onClick={handleCamera} />
          </>
        ) : null}

      </div>
    </div>
  );
};

export default MessageComposer;