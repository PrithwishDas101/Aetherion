import { axiosInstance, getApiErrorResponse } from "./index.js";

// SEND MESSAGE
export const createMessage = async (message) => {
  try {
    const response = await axiosInstance.post(
      "/api/v1/message/send-message",
      message,
    );

    return response.data;
  } catch (error) {
    return error.response?.data;
  }
};

// SEND MEDIA MESSAGE
export const createMediaMessage = async (formData) => {
  try {
    const response = await axiosInstance.post(
      "/api/v1/message/send-message",
      formData,
    );

    return response.data;
  } catch (error) {
    return error.response?.data;
  }
};

// GET ALL MESSAGES
export const getAllMessages = async (chatId, config = {}) => {
  try {
    const response = await axiosInstance.get(
      `/api/v1/message/${chatId}`,
      config,
    );

    return response.data;
  } catch (error) {
    return error.response?.data;
  }
};


// MESSAGE INTERACTIONS
export const editMessage = async (messageId, text) => {
  try {
    const response = await axiosInstance.patch(`/api/v1/message/${messageId}`, { text });
    return response.data;
  } catch (error) {
    return error.response?.data;
  }
};

export const deleteMessage = async (messageId, scope) => {
  try {
    const response = await axiosInstance.delete(`/api/v1/message/${messageId}`, {
      params: { scope },
    });
    return response.data;
  } catch (error) {
    return getApiErrorResponse(
      error,
      error.response
        ? `Delete request failed (HTTP ${error.response.status}).`
        : "Could not reach the Aetherion API. Check the server URL and connection.",
    );
  }
};

export const toggleMessageStar = async (messageId) => {
  try {
    const response = await axiosInstance.post("/api/v1/message/" + messageId + "/star");
    return response.data;
  } catch (error) {
    return getApiErrorResponse(
      error,
      error.response
        ? `Star request failed (HTTP ${error.response.status}).`
        : "Could not reach the Aetherion API. Check the server URL and connection.",
    );
  }
};

export const reactToMessage = async (messageId, emoji) => {
  try {
    const response = await axiosInstance.post(`/api/v1/message/${messageId}/reaction`, { emoji });
    return response.data;
  } catch (error) {
    return getApiErrorResponse(
      error,
      error.response
        ? `Reaction request failed (HTTP ${error.response.status}).`
        : "Could not reach the Aetherion API. Check the server URL and connection.",
    );
  }
};

export const forwardMessages = async (messageIds, recipientIds) => {
  try {
    const response = await axiosInstance.post("/api/v1/message/forward", {
      messageIds,
      recipientIds,
    });
    return response.data;
  } catch (error) {
    return getApiErrorResponse(
      error,
      error.response
        ? `Forward request failed (HTTP ${error.response.status}).`
        : "Could not reach the Aetherion API. Check the server URL and connection.",
    );
  }
};
