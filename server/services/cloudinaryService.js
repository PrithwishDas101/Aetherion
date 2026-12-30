import cloudinary from "../config/cloudinary.js";

const CLOUDINARY_UPLOAD_TIMEOUT_MS = 3 * 60 * 1000;

export const uploadBufferToCloudinary = (
  buffer,
  options,
  timeoutMs = CLOUDINARY_UPLOAD_TIMEOUT_MS,
) =>
  new Promise((resolve, reject) => {
    let stream;
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) return;

      const error = new Error("Cloudinary upload timed out.");
      settle(reject, error);
      stream?.destroy(error);
    }, timeoutMs);

    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      callback(value);
    };

    try {
      stream = cloudinary.uploader.upload_stream(options, (error, result) => {
        if (error) {
          settle(reject, error);
          return;
        }

        settle(resolve, result);
      });

      stream.once("error", (error) => settle(reject, error));
      stream.end(buffer);
    } catch (error) {
      settle(reject, error);
    }
  });

export const deleteUploadedMedia = async (publicId, resourceType = "image") => {
  if (!publicId) {
    return null;
  }

  return cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
  });
};

export const uploadImage = (buffer, folder = "aetherion/profile-pictures") =>
  uploadBufferToCloudinary(buffer, {
    folder,
    resource_type: "image",
    transformation: [
      {
        width: 512,
        height: 512,
        crop: "limit",
        quality: "auto",
        fetch_format: "auto",
      },
    ],
  });

export const deleteImage = async (publicId) => {
  if (!publicId) {
    return null;
  }

  return cloudinary.uploader.destroy(publicId, {
    resource_type: "image",
  });
};

export const uploadVideo = (buffer, folder = "aetherion/chat-videos") =>
  uploadBufferToCloudinary(buffer, {
    folder,
    resource_type: "video",
  });

export const uploadAudio = (buffer, folder = "aetherion/chat-audio") =>
  uploadBufferToCloudinary(buffer, {
    folder,
    // Cloudinary stores audio assets under the video resource type.
    resource_type: "video",
  });

export const uploadGif = (buffer, folder = "aetherion/chat-gifs") =>
  uploadBufferToCloudinary(buffer, {
    folder,
    resource_type: "image",
  });

export const uploadDocument = (buffer, folder = "aetherion/chat-documents") =>
  uploadBufferToCloudinary(buffer, {
    folder,
    resource_type: "raw",
  });

export const uploadProfileBanner = (
  buffer,
  folder = "aetherion/profile-banners",
) =>
  uploadBufferToCloudinary(buffer, {
    folder,
    resource_type: "image",
    transformation: [
      {
        width: 1600,
        height: 400,
        crop: "limit",
        quality: "auto",
        fetch_format: "auto",
      },
    ],
  });
