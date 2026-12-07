import mongoose from "mongoose";

import User from "../models/User.js";
import Contact from "../models/Contact.js";
import Chat from "../models/Chat.js";
import Message from "../models/Message.js";
import ContactRequest from "../models/ContactRequest.js"
import { isOnline } from "../socket/presenceStore.js";
import { logSafeError } from "../utils/safeLogging.js";
import { MAX_CONTACT_PROFILE_MEDIA } from "../utils/queryLimits.js";

const PUBLIC_PROFILE_PROJECTION = [
  "_id",
  "firstName",
  "lastName",
  "email",
  "pronouns",
  "bio",
  "profilePic",
  "profileBanner",
  "avatarDecoration",
  "publicPresenceStatus",
  "customStatus",
  "lastSeen",
  "connections",
  "createdAt",
].join(" ");

const CONTACT_PROJECTION = [
  "_id",
  "firstName",
  "lastName",
  "profilePic",
  "avatarDecoration",
  "publicPresenceStatus",
  "lastSeen",
].join(" ");

const MEDIA_TYPES = ["image", "video", "gif", "document"];

const MEDIA_PROJECTION = [
  "_id",
  "sender",
  "type",
  "text",
  "mediaUrl",
  "document",
  "createdAt",
].join(" ");

// GET CONTACT PROFILE
export const getContactProfile = async (req, res) => {
  try {
    const viewerId = String(req.user.userId);
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
    }

    if (viewerId === String(userId)) {
      return res.status(400).json({
        success: false,
        message: "You cannot open your own profile as a contact profile.",
      });
    }

    const targetUserId = new mongoose.Types.ObjectId(userId);
    const viewerObjectId = new mongoose.Types.ObjectId(viewerId);

    // PROFILE
    const profile = await User.findById(targetUserId)
      .select(PUBLIC_PROFILE_PROJECTION)
      .lean();

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    // PRESENCE
    const currentlyOnline = isOnline(targetUserId);

    const effectivePresenceStatus =
      profile.publicPresenceStatus === "automatic"
        ? currentlyOnline
          ? "online"
          : "off_planet"
        : profile.publicPresenceStatus;

    const publicProfile = {
      ...profile,
      effectivePresenceStatus,
    };

    // CONTACT RELATIONSHIP
    const contactRelationship = await Contact.exists({
      owner: viewerObjectId,
      contact: targetUserId,
    });

    const isContact = Boolean(contactRelationship);

    let contactStatus = "none";

    if (isContact) {
      contactStatus = "contact";
    } else {
      const outgoingRequest = await ContactRequest.exists({
        requester: viewerObjectId,
        recipient: targetUserId,
      });

      if (outgoingRequest) {
        contactStatus = "outgoing_pending";
      } else {
        const incomingRequest = await ContactRequest.exists({
          requester: targetUserId,
          recipient: viewerObjectId,
        });

        if (incomingRequest) {
          contactStatus = "incoming_pending";
        }
      }
    }

    // VIEWED USER'S CONTACTS
    const contactDocuments = await Contact.find({
      owner: targetUserId,
    })
      .sort({
        createdAt: -1,
      })
      .limit(5)
      .populate({
        path: "contact",
        select: CONTACT_PROJECTION,
      })
      .lean();

    const contacts = contactDocuments
      .filter((item) => item.contact)
      .map((item) => ({
        ...item.contact,
        addedAt: item.createdAt,
      }));

    // ONE-TO-ONE CHAT
    const chat = await Chat.findOne({
      members: {
        $all: [viewerObjectId, targetUserId],
      },
      $expr: {
        $eq: [
          {
            $size: "$members",
          },
          2,
        ],
      },
    })
      .select("_id")
      .lean();

    // LATEST 20 MEDIA / DOCUMENT MESSAGES
    let media = [];

    if (chat?._id) {
      media = await Message.find({
        chatId: chat._id,
        type: {
          $in: MEDIA_TYPES,
        },
        deletedForEveryone: { $ne: true },
        deletedFor: { $ne: viewerObjectId },
      })
        .select(MEDIA_PROJECTION)
        .sort({
          createdAt: -1,
        })
        .limit(20)
        .lean();
    }

    let mediaTotal = 0;

    if (chat?._id) {
      mediaTotal = await Message.countDocuments({
        chatId: chat._id,
        type: {
          $in: MEDIA_TYPES,
        },
        deletedForEveryone: { $ne: true },
        deletedFor: { $ne: viewerObjectId },
      });
    }

    return res.status(200).json({
      success: true,
      message: "Contact profile fetched successfully.",
      data: {
        profile: publicProfile,
        isContact,
        contactStatus,
        contacts,
        media,
        mediaTotal,
      },
    });
  } catch (error) {
    logSafeError("Get contact profile", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch contact profile.",
    });
  }
};

// GET SHARED STARRED MESSAGES FOR A ONE-TO-ONE CHAT
export const getContactProfileStarredMessages = async (req, res) => {
  try {
    const viewerId = String(req.user.userId);
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    if (viewerId === String(userId)) {
      return res.status(400).json({
        success: false,
        message: "Open a contact profile to view shared starred messages.",
      });
    }

    const viewerObjectId = new mongoose.Types.ObjectId(viewerId);
    const targetUserId = new mongoose.Types.ObjectId(userId);
    const chat = await Chat.findOne({
      members: { $all: [viewerObjectId, targetUserId] },
      $expr: { $eq: [{ $size: "$members" }, 2] },
    })
      .select("_id")
      .lean();

    if (!chat?._id) {
      return res.status(200).json({
        success: true,
        data: { starred: [], total: 0 },
      });
    }

    const starredFilter = {
      chatId: chat._id,
      starred: true,
      deletedForEveryone: { $ne: true },
      deletedFor: { $ne: viewerObjectId },
    };

    const [starred, total] = await Promise.all([
      Message.find(starredFilter)
        .select("_id chatId sender type text mediaUrl audioDuration document poll location contact replyTo createdAt starred starredAt")
        .populate({
          path: "sender",
          select: "_id firstName lastName profilePic avatarDecoration",
        })
        .populate({
          path: "replyTo",
          select: "_id text sender type mediaUrl audioDuration document poll location contact deletedForEveryone deletedFor",
          populate: {
            path: "sender",
            select: "_id firstName lastName",
          },
        })
        .sort({ createdAt: 1, _id: 1 })
        .limit(MAX_CONTACT_PROFILE_MEDIA)
        .lean(),
      Message.countDocuments(starredFilter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Starred messages fetched successfully.",
      data: { starred, total },
    });
  } catch (error) {
    logSafeError("Get contact profile starred messages", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch starred messages.",
    });
  }
};

// GET ALL CONTACT MEDIA / DOCUMENTS
export const getContactProfileMedia = async (req, res) => {
  try {
    const viewerId = String(req.user.userId);
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid user ID.",
      });
    }

    if (viewerId === String(userId)) {
      return res.status(400).json({
        success: false,
        message: "You cannot open your own media as a contact profile.",
      });
    }

    const viewerObjectId = new mongoose.Types.ObjectId(viewerId);
    const targetUserId = new mongoose.Types.ObjectId(userId);

    const chat = await Chat.findOne({
      members: {
        $all: [viewerObjectId, targetUserId],
      },
      $expr: {
        $eq: [
          {
            $size: "$members",
          },
          2,
        ],
      },
    })
      .select("_id")
      .lean();

    if (!chat?._id) {
      return res.status(200).json({
        success: true,
        data: {
          media: [],
          total: 0,
        },
      });
    }

    const mediaFilter = {
      chatId: chat._id,
      type: {
        $in: MEDIA_TYPES,
      },
      deletedForEveryone: { $ne: true },
      deletedFor: { $ne: viewerObjectId },
    };
    const [media, total] = await Promise.all([
      Message.find(mediaFilter)
        .select(MEDIA_PROJECTION)
        .sort({
          createdAt: -1,
          _id: -1,
        })
        .limit(MAX_CONTACT_PROFILE_MEDIA)
        .lean(),
      Message.countDocuments(mediaFilter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Contact profile media fetched successfully.",
      data: {
        media,
        total,
      },
    });
  } catch (error) {
    logSafeError("Get contact profile media", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch contact media.",
    });
  }
};
