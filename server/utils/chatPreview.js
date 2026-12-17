import mongoose from "mongoose";

import Message from "../models/Message.js";

const toObjectId = (value) =>
  value instanceof mongoose.Types.ObjectId
    ? value
    : new mongoose.Types.ObjectId(String(value));

// The stored Chat.lastMessage remains shared between participants. This query
// derives the newest message that a specific participant has not hidden.
export const getLastVisibleMessageForUser = async (chatId, userId) => {
  return Message.findOne({
    chatId,
    deletedFor: { $ne: toObjectId(userId) },
  }).sort({
    createdAt: -1,
    _id: -1,
  });
};

// Resolve previews for a chat list in one aggregation instead of issuing one
// latest-message query per chat.
export const getLastVisibleMessagesForUser = async (chatIds, userId) => {
  if (!Array.isArray(chatIds) || chatIds.length === 0) {
    return new Map();
  }

  const userObjectId = toObjectId(userId);
  const chatObjectIds = chatIds.map(toObjectId);

  const latestRows = await Message.aggregate([
    {
      $match: {
        chatId: { $in: chatObjectIds },
        deletedFor: { $ne: userObjectId },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$chatId",
        messageId: { $first: "$_id" },
      },
    },
  ]);

  if (!latestRows.length) {
    return new Map();
  }

  const messages = await Message.find({
    _id: { $in: latestRows.map((row) => row.messageId) },
  });

  const messagesById = new Map(
    messages.map((message) => [String(message._id), message]),
  );

  return new Map(
    latestRows.map((row) => [
      String(row._id),
      messagesById.get(String(row.messageId)) || null,
    ]),
  );
};
