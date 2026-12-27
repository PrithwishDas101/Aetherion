import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    chatId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Chat",
      required: true,
    },

    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    type: {
      type: String,
      enum: [
        "text",
        "gif",
        "image",
        "video",
        "audio",
        "document",
        "poll",
        "location",
        "contact",
      ],
      default: "text",
    },

    text: {
      type: String,
      trim: true,
      default: "",
    },

    mediaUrl: {
      type: String,
      trim: true,
      default: null,
    },

    audioDuration: {
      type: Number,
      min: 0,
      max: 300,
      default: 0,
    },

    // Cloudinary asset identifier used to permanently remove voice notes.
    audioPublicId: {
      type: String,
      trim: true,
      default: null,
    },

    document: {
      name: {
        type: String,
        trim: true,
        default: null,
      },

      mimeType: {
        type: String,
        trim: true,
        default: null,
      },

      size: {
        type: Number,
        default: null,
      },
    },

    poll: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Poll",
      default: null,
    },

    location: {
      latitude: {
        type: Number,
        default: null,
      },

      longitude: {
        type: Number,
        default: null,
      },

      address: {
        type: String,
        trim: true,
        default: null,
      },
    },

    contact: {
      userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      firstName: {
        type: String,
        trim: true,
        default: null,
      },

      lastName: {
        type: String,
        trim: true,
        default: null,
      },

      email: {
        type: String,
        trim: true,
        default: null,
      },

      profilePic: {
        type: String,
        trim: true,
        default: null,
      },

      avatarDecoration: {
        type: String,
        enum: ["none", "aether-orbit", "initial", "moonlit"],
        default: "none",
      },
    },

    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    read: {
      type: Boolean,
      default: false,
    },

    editedAt: { type: Date, default: null },
    deletedForEveryone: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    deletedFor: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    forwarded: { type: Boolean, default: false },
    // Original author survives forwarding chains; sender remains the user who forwarded this copy.
    originalSender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    starred: { type: Boolean, default: false },
    starredAt: { type: Date, default: null },
    reactions: [{
      userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      emoji: { type: String, enum: ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉"], required: true },
    }],
  },
  {
    timestamps: true,
  },
);

messageSchema.index({ chatId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ chatId: 1, type: 1, createdAt: -1, _id: -1 });
messageSchema.index({ chatId: 1, starred: 1, createdAt: 1, _id: 1 });

const Message = mongoose.model("Message", messageSchema);

export default Message;
