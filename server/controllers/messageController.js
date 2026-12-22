import mongoose from "mongoose";

import Message from "../models/Message.js";
import Chat from "../models/Chat.js";
import User from "../models/User.js";
import {
  deleteUploadedMedia,
  uploadImage,
  uploadGif,
  uploadVideo,
  uploadAudio,
  uploadDocument,
} from "../services/cloudinaryService.js";
import {
  logSafeDiagnostic,
  logSafeError,
} from "../utils/safeLogging.js";
import { MAX_MESSAGES_PER_CHAT_HISTORY } from "../utils/queryLimits.js";
import { isAllowedGiphyMediaUrl } from "../utils/giphyUrl.js";
import { getLastVisibleMessageForUser } from "../utils/chatPreview.js";

// SEND MESSAGES
export const sendMessage = async (req, res) => {
  let uploadedMediaPublicId = null;
  let uploadedMediaResourceType = "image";

  try {
    const {
      chatId,
      text,
      type = "text",
      mediaUrl: incomingMediaUrl,
      replyTo,
      location,
      contact,
      audioDuration,
    } = req.body;

    const uploadedFile = req.file;

    logSafeDiagnostic("Message request received", {
      chatId,
      type,
      hasFile: Boolean(uploadedFile),
    });

    if (!chatId) {
      return res.status(400).json({
        success: false,
        message: "Chat ID is required.",
      });
    }

    if (type === "text" && !text?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Message text is required.",
      });
    }

    if (type === "gif" && !incomingMediaUrl && !uploadedFile) {
      return res.status(400).json({
        success: false,
        message: "GIF file or GIF URL is required.",
      });
    }

    if (type === "audio") {
      const duration = Number(audioDuration);
      if (!uploadedFile || !Number.isFinite(duration) || duration <= 0 || duration > 300) {
        return res.status(400).json({
          success: false,
          message: "A valid voice recording up to 5 minutes is required.",
        });
      }
    }

    // LOCATION
    if (type === "location") {
      const latitude = Number(location?.latitude);
      const longitude = Number(location?.longitude);

      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return res.status(400).json({
          success: false,
          message: "Valid location coordinates are required.",
        });
      }

      if (
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        return res.status(400).json({
          success: false,
          message: "Location coordinates are out of range.",
        });
      }
    }

    // CONTACT
    if (type === "contact") {
      if (!contact?.userId) {
        return res.status(400).json({
          success: false,
          message: "Contact user ID is required.",
        });
      }

      if (!mongoose.Types.ObjectId.isValid(contact.userId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid contact user ID.",
        });
      }
    }

    const senderId = String(req.user.userId);

    const chat = await Chat.findOne({
      _id: chatId,
      members: senderId,
    });

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found.",
      });
    }

    if (
      type === "gif" &&
      !uploadedFile &&
      !isAllowedGiphyMediaUrl(incomingMediaUrl)
    ) {
      return res.status(400).json({
        success: false,
        message: "Only HTTPS GIPHY media URLs are supported.",
      });
    }

    if (replyTo) {
      if (!mongoose.Types.ObjectId.isValid(replyTo)) {
        return res.status(400).json({
          success: false,
          message: "Invalid reply message ID.",
        });
      }

      const repliedMessage = await Message.findOne({
        _id: replyTo,
        chatId: chat._id,
      });

      if (!repliedMessage) {
        return res.status(400).json({
          success: false,
          message: "Reply message does not belong to this chat.",
        });
      }

      if (
        repliedMessage.deletedForEveryone ||
        repliedMessage.deletedFor?.some((id) => String(id) === senderId)
      ) {
        return res.status(400).json({
          success: false,
          message: "You cannot reply to a deleted message.",
        });
      }
    }

    let sharedContact = null;

    if (type === "contact") {
      const contactUserId = String(contact.userId);

      const hasExistingChat = await Chat.exists({
        members: {
          $all: [senderId, contactUserId],
        },
      });

      if (!hasExistingChat) {
        return res.status(403).json({
          success: false,
          message: "You can only share contacts you already have a chat with.",
        });
      }

      const contactUser = await User.findById(contactUserId).select(
        "_id firstName lastName email profilePic avatarDecoration",
      );

      if (!contactUser) {
        return res.status(404).json({
          success: false,
          message: "Contact user not found.",
        });
      }

      sharedContact = {
        userId: contactUser._id,
        firstName: contactUser.firstName,
        lastName: contactUser.lastName,
        email: contactUser.email,
        profilePic: contactUser.profilePic,
        avatarDecoration: contactUser.avatarDecoration,
      };
    }

    const receiver = chat.members.find((member) => String(member) !== senderId);

    if (!receiver) {
      return res.status(400).json({
        success: false,
        message: "Message receiver not found.",
      });
    }

    let finalMediaUrl = null;

    // IMAGE
    if (type === "image") {
      if (!uploadedFile) {
        return res.status(400).json({
          success: false,
          message: "Image file is required.",
        });
      }

      logSafeDiagnostic("Message media upload started", { chatId, type });

      const uploadResult = await uploadImage(
        uploadedFile.buffer,
        "aetherion/chat-images",
      );

      finalMediaUrl = uploadResult.secure_url;
      uploadedMediaPublicId = uploadResult.public_id;

      logSafeDiagnostic("Message media upload completed", { chatId, type });
    }

    // GIF
    if (type === "gif") {
      if (uploadedFile) {
        logSafeDiagnostic("Message media upload started", { chatId, type });

        const uploadResult = await uploadGif(
          uploadedFile.buffer,
          "aetherion/chat-gifs",
        );

        finalMediaUrl = uploadResult.secure_url;
        uploadedMediaPublicId = uploadResult.public_id;

        logSafeDiagnostic("Message media upload completed", { chatId, type });
      } else {
        finalMediaUrl = incomingMediaUrl;
      }
    }

    // VIDEO
    if (type === "video") {
      if (!uploadedFile) {
        return res.status(400).json({
          success: false,
          message: "Video file is required.",
        });
      }

      logSafeDiagnostic("Message media upload started", { chatId, type });

      const uploadResult = await uploadVideo(
        uploadedFile.buffer,
        "aetherion/chat-videos",
      );

      finalMediaUrl = uploadResult.secure_url;
      uploadedMediaPublicId = uploadResult.public_id;
      uploadedMediaResourceType = "video";

      logSafeDiagnostic("Message media upload completed", { chatId, type });
    }

    // AUDIO / VOICE NOTE
    if (type === "audio") {
      logSafeDiagnostic("Voice note upload started", { chatId, type });

      const uploadResult = await uploadAudio(
        uploadedFile.buffer,
        "aetherion/chat-audio",
      );

      finalMediaUrl = uploadResult.secure_url;
      uploadedMediaPublicId = uploadResult.public_id;
      uploadedMediaResourceType = "video";

      logSafeDiagnostic("Voice note upload completed", { chatId, type });
    }

    // DOCUMENT
    if (type === "document") {
      if (!uploadedFile) {
        return res.status(400).json({
          success: false,
          message: "Document file is required.",
        });
      }

      logSafeDiagnostic("Message media upload started", { chatId, type });

      const uploadResult = await uploadDocument(
        uploadedFile.buffer,
        "aetherion/chat-documents",
      );

      finalMediaUrl = uploadResult.secure_url;
      uploadedMediaPublicId = uploadResult.public_id;
      uploadedMediaResourceType = "raw";

      logSafeDiagnostic("Message media upload completed", { chatId, type });
    }

    logSafeDiagnostic("Saving message", {
      chatId,
      type,
    });

    const receiverId = String(receiver);
    const unreadField = `unreadMessageCount.${receiverId}`;

    const session = await mongoose.startSession();
    let savedMessage;
    let updatedChat;

    try {
      await session.withTransaction(async () => {
        savedMessage = new Message({
          chatId,
          sender: senderId,
          type,
          text: text?.trim() || "",
          mediaUrl: finalMediaUrl,
          audioDuration: type === "audio" ? Math.round(Number(audioDuration)) : 0,
          audioPublicId: type === "audio" ? uploadedMediaPublicId : null,

          document:
            type === "document" && uploadedFile
              ? {
                  name: uploadedFile.originalname,
                  mimeType: uploadedFile.mimetype,
                  size: uploadedFile.size,
                }
              : undefined,

          location:
            type === "location"
              ? {
                  latitude: Number(location.latitude),
                  longitude: Number(location.longitude),
                  address:
                    typeof location.address === "string" &&
                    location.address.trim()
                      ? location.address.trim()
                      : null,
                }
              : undefined,

          contact: type === "contact" ? sharedContact : undefined,

          replyTo: replyTo || null,
          read: false,
        });

        await savedMessage.save({ session });

        updatedChat = await Chat.findByIdAndUpdate(
          chatId,
          {
            $set: {
              lastMessage: savedMessage._id,
            },

            $inc: {
              [unreadField]: 1,
            },
          },
          {
            returnDocument: "after",
            runValidators: true,
            session,
          },
        );

        if (!updatedChat) {
          throw new Error("Chat update failed after message creation.");
        }
      });
    } catch (transactionError) {
      if (uploadedMediaPublicId) {
        try {
          await deleteUploadedMedia(
            uploadedMediaPublicId,
            uploadedMediaResourceType,
          );
        } catch (cleanupError) {
          logSafeError("Message media cleanup", cleanupError, {
            chatId,
            type,
          });
        }
      }

      throw transactionError;
    } finally {
      await session.endSession();
    }

    await savedMessage.populate({
      path: "replyTo",
      select: "text sender type mediaUrl document poll location contact audioDuration deletedForEveryone editedAt deletedFor",
    });

    await updatedChat.populate("members");
    await updatedChat.populate("lastMessage");

    logSafeDiagnostic("Message saved", {
      chatId,
      messageId: savedMessage._id,
      type: savedMessage.type,
    });

    return res.status(201).json({
      success: true,
      message: "Message sent successfully!",
      data: savedMessage,
      chat: updatedChat,
    });
  } catch (error) {
    logSafeError("Send message", error, {
      chatId: req.body?.chatId,
      type: req.body?.type,
    });

    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

// FORWARD UP TO 20 MESSAGES TO UP TO 5 RECIPIENTS
export const forwardMessages = async (req, res) => {
  try {
    const senderId = new mongoose.Types.ObjectId(String(req.user.userId)).toHexString();
    const { messageIds, recipientIds } = req.body || {};

    if (
      !Array.isArray(messageIds) ||
      messageIds.length < 1 ||
      messageIds.length > 20 ||
      !messageIds.every((id) => mongoose.Types.ObjectId.isValid(id)) ||
      new Set(messageIds.map((id) => new mongoose.Types.ObjectId(id).toHexString())).size !== messageIds.length
    ) {
      return res.status(400).json({
        success: false,
        message: "Select between 1 and 20 valid messages to forward.",
      });
    }

    if (
      !Array.isArray(recipientIds) ||
      recipientIds.length < 1 ||
      recipientIds.length > 5 ||
      !recipientIds.every((id) => mongoose.Types.ObjectId.isValid(id)) ||
      new Set(recipientIds.map((id) => new mongoose.Types.ObjectId(id).toHexString())).size !== recipientIds.length ||
      recipientIds.some((id) => new mongoose.Types.ObjectId(id).toHexString() === senderId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Choose between 1 and 5 valid recipients.",
      });
    }

    const normalizedMessageIds = messageIds.map((id) =>
      new mongoose.Types.ObjectId(id).toHexString(),
    );
    const normalizedRecipientIds = recipientIds.map((id) =>
      new mongoose.Types.ObjectId(id).toHexString(),
    );

    const sourceMessages = await Message.find({
      _id: { $in: normalizedMessageIds },
      deletedForEveryone: { $ne: true },
      deletedFor: { $ne: senderId },
    }).sort({ createdAt: 1, _id: 1 });

    if (sourceMessages.length !== messageIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more selected messages are no longer available.",
      });
    }

    const sourceChatIds = new Set(sourceMessages.map((item) => String(item.chatId)));
    if (sourceChatIds.size !== 1) {
      return res.status(400).json({
        success: false,
        message: "Messages must belong to the same conversation.",
      });
    }

    const sourceChat = await Chat.findOne({
      _id: sourceMessages[0].chatId,
      members: senderId,
    });
    if (!sourceChat) {
      return res.status(404).json({
        success: false,
        message: "Source conversation not found.",
      });
    }

    const forwardableTypes = new Set([
      "text",
      "image",
      "gif",
      "video",
      "audio",
      "document",
    ]);
    if (sourceMessages.some((item) => !forwardableTypes.has(item.type))) {
      return res.status(400).json({
        success: false,
        message: "Polls, locations and contact cards cannot be forwarded yet.",
      });
    }

    const recipientObjectIds = normalizedRecipientIds.map(
      (id) => new mongoose.Types.ObjectId(id),
    );
    const existingUsers = await User.countDocuments({
      _id: { $in: recipientObjectIds },
    });
    if (existingUsers !== recipientObjectIds.length) {
      return res.status(404).json({
        success: false,
        message: "One or more recipients could not be found.",
      });
    }

    // Resolve or create each one-to-one destination chat without changing
    // the source conversation or its messages.
    const destinations = [];
    for (const recipientId of normalizedRecipientIds) {
      const pairKey = [senderId, recipientId].sort().join(":");
      let destinationChat =
        (await Chat.findOne({ pairKey })) ||
        (await Chat.findOne({
          members: { $all: [senderId, recipientId] },
          $expr: { $eq: [{ $size: "$members" }, 2] },
        }));

      if (!destinationChat) {
        try {
          destinationChat = await Chat.create({
            members: [senderId, recipientId],
            pairKey,
            unreadMessageCount: new Map([
              [senderId, 0],
              [recipientId, 0],
            ]),
          });
        } catch (error) {
          if (error?.code !== 11000) throw error;
          destinationChat =
            (await Chat.findOne({ pairKey })) ||
            (await Chat.findOne({
              members: { $all: [senderId, recipientId] },
              $expr: { $eq: [{ $size: "$members" }, 2] },
            }));
          if (!destinationChat) throw error;
        }
      }

      if (!destinationChat) {
        throw new Error("Unable to prepare a recipient conversation.");
      }

      destinations.push({ recipientId, chat: destinationChat });
    }

    const session = await mongoose.startSession();
    let insertedMessages = [];
    try {
      await session.withTransaction(async () => {
        const messageDocuments = [];
        const destinationMessageRanges = [];

        for (const destination of destinations) {
          const startIndex = messageDocuments.length;
          for (const source of sourceMessages) {
            messageDocuments.push({
              chatId: destination.chat._id,
              sender: senderId,
              type: source.type,
              text: source.text || "",
              mediaUrl: source.mediaUrl || null,
              audioDuration: source.type === "audio" ? source.audioDuration : 0,
              // Forwarded voice notes intentionally share the source asset.
              // Delete-for-everyone checks for remaining references before
              // removing the Cloudinary asset.
              audioPublicId: source.type === "audio" ? source.audioPublicId : null,
              document: source.type === "document" ? source.document?.toObject?.() || source.document : undefined,
              forwarded: true,
              read: false,
            });
          }
          destinationMessageRanges.push({
            ...destination,
            startIndex,
            endIndex: messageDocuments.length,
          });
        }

        insertedMessages = await Message.insertMany(messageDocuments, {
          session,
          ordered: true,
        });

        for (const range of destinationMessageRanges) {
          const latestMessage = insertedMessages[range.endIndex - 1];
          const unreadField = `unreadMessageCount.${range.recipientId}`;
          const update = await Chat.updateOne(
            { _id: range.chat._id, members: { $all: [senderId, range.recipientId] } },
            {
              $set: { lastMessage: latestMessage._id },
              $inc: { [unreadField]: sourceMessages.length },
            },
            { session },
          );

          if (!update.matchedCount) {
            throw new Error("A recipient conversation changed during forwarding.");
          }
        }
      });
    } finally {
      await session.endSession();
    }

    const results = [];
    const io = req.app.get("io");

    for (let index = 0; index < destinations.length; index += 1) {
      const destination = destinations[index];
      const startIndex = index * sourceMessages.length;
      const forwardedForRecipient = insertedMessages.slice(
        startIndex,
        startIndex + sourceMessages.length,
      );

      const populatedChat = await Chat.findById(destination.chat._id)
        .populate("members")
        .populate("lastMessage");

      for (const forwardedMessage of forwardedForRecipient) {
        io?.to(destination.recipientId).emit("receive-message", {
          message: forwardedMessage,
          chat: populatedChat,
        });
      }

      results.push({
        recipientId: destination.recipientId,
        chat: populatedChat,
        messages: forwardedForRecipient,
      });
    }

    return res.status(201).json({
      success: true,
      message: "Messages forwarded successfully.",
      data: results,
    });
  } catch (error) {
    logSafeError("Forward messages", error, {
      messageCount: Array.isArray(req.body?.messageIds) ? req.body.messageIds.length : 0,
      recipientCount: Array.isArray(req.body?.recipientIds) ? req.body.recipientIds.length : 0,
    });
    return res.status(500).json({
      success: false,
      message: "Unable to forward messages right now.",
    });
  }
};

// GET ALL MESSAGES
export const getAllMessages = async (req, res) => {
  try {
    const { chatId } = req.params;

    const chat = await Chat.findOne({
      _id: chatId,
      members: req.user.userId,
    });

    if (!chat) {
      return res.status(404).json({
        success: false,
        message: "Chat not found.",
      });
    }

    const messages = await Message.find({
      chatId,
      deletedFor: { $ne: req.user.userId },
    })
      .populate({
        path: "replyTo",
        select: "text sender type mediaUrl document poll location contact audioDuration deletedForEveryone editedAt deletedFor",
      })
      .populate({
        path: "poll",
      })
      .sort({
        createdAt: -1,
        _id: -1,
      })
      .limit(MAX_MESSAGES_PER_CHAT_HISTORY);

    messages.reverse();

    return res.status(200).json({
      success: true,
      message: "Messages fetched successfully!",
      data: messages,
    });
  } catch (error) {
    logSafeError("Get all messages", error, {
      chatId: req.params?.chatId,
    });

    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};


// EDIT A MESSAGE
export const editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { text } = req.body;
    if (!mongoose.Types.ObjectId.isValid(messageId)) return res.status(400).json({ success: false, message: "Invalid message ID." });
    if (typeof text !== "string" || !text.trim() || text.trim().length > 5000) {
      return res.status(400).json({ success: false, message: "Message text must be between 1 and 5000 characters." });
    }
    const message = await Message.findOne({
      _id: messageId, sender: req.user.userId, deletedForEveryone: { $ne: true },
      deletedFor: { $ne: req.user.userId }, type: "text",
    });
    if (!message) return res.status(404).json({ success: false, message: "Message not found or cannot be edited." });
    const chat = await Chat.findOne({ _id: message.chatId, members: req.user.userId });
    if (!chat) return res.status(404).json({ success: false, message: "Message not found." });
    message.text = text.trim();
    message.editedAt = new Date();
    await message.save();
    await message.populate({
      path: "replyTo",
      select: "text sender type mediaUrl document poll location contact audioDuration deletedForEveryone editedAt deletedFor",
    });
    return res.status(200).json({ success: true, message: "Message updated.", data: message });
  } catch (error) {
    logSafeError("Edit message", error, { messageId: req.params?.messageId });
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

// DELETE A MESSAGE FOR ONE USER OR EVERYONE
export const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const scope = req.query?.scope || req.body?.scope;
    if (!mongoose.Types.ObjectId.isValid(messageId)) return res.status(400).json({ success: false, message: "Invalid message ID." });
    if (!["me", "everyone"].includes(scope)) return res.status(400).json({ success: false, message: "Invalid deletion scope." });
    const message = await Message.findById(messageId);
    if (!message) return res.status(404).json({ success: false, message: "Message not found." });
    const chat = await Chat.findOne({ _id: message.chatId, members: req.user.userId });
    if (!chat) return res.status(404).json({ success: false, message: "Message not found." });
    if (scope === "everyone" && String(message.sender) !== String(req.user.userId)) {
      return res.status(403).json({ success: false, message: "You can only delete your own messages for everyone." });
    }
    if (message.deletedForEveryone && scope === "everyone") {
      const lastMessagePreview = await getLastVisibleMessageForUser(
        message.chatId,
        req.user.userId,
      );
      return res.status(200).json({
        success: true,
        data: message,
        lastMessagePreview,
      });
    }

    // Keep the Cloudinary identifier and URL before clearing the message.
    // Forwarded voice notes may share this asset with other message records.
    const audioMediaUrl = message.type === "audio" ? message.mediaUrl : null;
    let audioPublicId = message.type === "audio" ? message.audioPublicId : null;
    if (scope === "everyone" && message.type === "audio" && !audioPublicId && message.mediaUrl) {
      try {
        const url = new URL(message.mediaUrl);
        const marker = "/video/upload/";
        const markerIndex = url.pathname.indexOf(marker);
        if (markerIndex >= 0) {
          let assetPath = url.pathname.slice(markerIndex + marker.length);
          assetPath = assetPath.replace(/^v\\d+\\//, "");
          audioPublicId = assetPath.replace(/\\.[^/.]+$/, "") || null;
        }
      } catch {
        // A malformed legacy URL must not prevent deleting the chat message.
      }
    }

    if (scope === "everyone") {
      message.deletedForEveryone = true;
      message.deletedAt = new Date();
      message.text = "";
      message.mediaUrl = null;
      message.audioDuration = 0;
      message.document = undefined;
      message.location = undefined;
      message.contact = undefined;
      message.poll = null;
      message.reactions = [];
      message.starred = false;
      message.starredAt = null;
    } else if (!message.deletedFor.some((id) => String(id) === String(req.user.userId))) {
      // Delete for me only hides it for this user; the other participant
      // still needs the same Cloudinary asset to play the voice note.
      message.deletedFor.push(req.user.userId);
    }
    await message.save();

    if (scope === "everyone" && message.type === "audio" && audioPublicId) {
      try {
        const remainingReferences = audioMediaUrl
          ? await Message.exists({
              _id: { $ne: message._id },
              type: "audio",
              mediaUrl: audioMediaUrl,
              deletedForEveryone: { $ne: true },
            })
          : false;

        if (!remainingReferences) {
          await deleteUploadedMedia(audioPublicId, "video");
        }
        message.audioPublicId = null;
        await message.save();
      } catch (cleanupError) {
        // Retain the ID on the deleted record so a failed cleanup can be retried.
        logSafeError("Voice note Cloudinary cleanup", cleanupError, { messageId });
      }
    } else if (scope === "everyone" && message.type === "audio" && !audioPublicId) {
      logSafeError("Voice note Cloudinary cleanup skipped: missing public ID", null, { messageId });
    }

    await message.populate({
      path: "replyTo",
      select: "text sender type mediaUrl document poll location contact audioDuration deletedForEveryone editedAt deletedFor",
    });

    const lastMessagePreview = await getLastVisibleMessageForUser(
      message.chatId,
      req.user.userId,
    );

    return res.status(200).json({
      success: true,
      message: scope === "everyone" ? "Message deleted for everyone." : "Message deleted for you.",
      data: message,
      lastMessagePreview,
    });
  } catch (error) {
    logSafeError("Delete message", error, { messageId: req.params?.messageId });
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const toggleMessageStar = async (req, res) => {
  try {
    const { messageId } = req.params;
    const userId = String(req.user.userId);

    if (!mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ success: false, message: "Invalid message ID." });
    }

    const message = await Message.findById(messageId);
    if (
      !message ||
      message.deletedForEveryone ||
      message.deletedFor?.some((id) => String(id) === userId)
    ) {
      return res.status(404).json({ success: false, message: "Message not found." });
    }

    const chat = await Chat.findOne({
      _id: message.chatId,
      members: userId,
    });

    if (!chat) {
      return res.status(404).json({ success: false, message: "Message not found." });
    }

    message.starred = !Boolean(message.starred);
    message.starredAt = message.starred ? new Date() : null;
    await message.save();

    await message.populate({
      path: "replyTo",
      select: "text sender type mediaUrl document poll location contact audioDuration deletedForEveryone editedAt deletedFor",
    });

    return res.status(200).json({
      success: true,
      message: message.starred ? "Message starred." : "Message unstarred.",
      data: message,
    });
  } catch (error) {
    logSafeError("Star message", error, { messageId: req.params?.messageId });
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

// ADD, CHANGE OR REMOVE A REACTION (ONE REACTION PER USER PER MESSAGE)
export const reactToMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;
    const allowedEmojis = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉"];
    if (!mongoose.Types.ObjectId.isValid(messageId)) return res.status(400).json({ success: false, message: "Invalid message ID." });
    if (typeof emoji !== "string" || !allowedEmojis.includes(emoji)) return res.status(400).json({ success: false, message: "Unsupported reaction." });
    const message = await Message.findById(messageId);
    if (!message || message.deletedForEveryone) return res.status(404).json({ success: false, message: "Message not found." });
    const chat = await Chat.findOne({ _id: message.chatId, members: req.user.userId });
    if (!chat) return res.status(404).json({ success: false, message: "Message not found." });
    // Older message documents may not have a reactions array yet.
    if (!Array.isArray(message.reactions)) message.reactions = [];
    const reactingUserId = String(req.user.userId);
    const index = message.reactions.findIndex((reaction) =>
      String(reaction.userId?._id || reaction.userId) === reactingUserId
    );
    if (index >= 0) {
      if (message.reactions[index].emoji === emoji) {
        message.reactions.splice(index, 1);
      } else {
        message.reactions[index].emoji = emoji;
      }
    } else {
      message.reactions.push({ userId: req.user.userId, emoji });
    }
    await message.save();
    await message.populate({
      path: "replyTo",
      select: "text sender type mediaUrl document poll location contact audioDuration deletedForEveryone editedAt deletedFor",
    });
    return res.status(200).json({ success: true, message: "Reaction updated.", data: message });
  } catch (error) {
    logSafeError("React to message", error, { messageId: req.params?.messageId });
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};
