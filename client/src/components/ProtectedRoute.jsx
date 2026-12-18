import { useEffect, useState } from "react";
import { useNavigate, Outlet } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import toast from "react-hot-toast";

import { getLoggedUser, getAllUsers } from "../apiCalls/userApi.js";
import { getAllChats } from "../apiCalls/chatApi.js";
import { showLoader, hideLoader } from "../redux/sliceLoader.js";
import {
  setUser,
  setAllUser,
  setAllChats,
  setInitialPresence,
  setBootstrapReady,
} from "../redux/userSlice.js";
import socket from "../sockets/socket.js";

const showLoggedOutToast = () =>
  toast.custom(
    () => (
      <div
        role="status"
        style={{
          background: "var(--toast-bg, #ffffff)",
          color: "var(--toast-color, #242424)",
          border: "1px solid rgba(128, 128, 128, 0.18)",
          borderRadius: "12px",
          padding: "12px 16px",
          fontSize: "14px",
          fontWeight: 500,
          boxShadow: "0 8px 28px rgba(0, 0, 0, 0.12)",
        }}
      >
        You were logged out
      </div>
    ),
    { duration: 3000 },
  );

function ProtectedRoute() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const bootstrapReady = useSelector(
    (state) => state.userReducer.bootstrapReady,
  );
  const [authStatus, setAuthStatus] = useState("checking");

  useEffect(() => {
    let cancelled = false;

    const invalidateSession = () => {
      dispatch(setBootstrapReady(false));
      localStorage.removeItem("token");
      socket.auth = { token: null };
      socket.disconnect();
      setAuthStatus("unauthenticated");
      navigate("/login", { replace: true });
    };

    const bootstrap = async () => {
      const token = localStorage.getItem("token");

      if (bootstrapReady) {
        setAuthStatus("authenticated");
        return;
      }

      if (!token) {
        if (!cancelled) {
          invalidateSession();
        }
        return;
      }

      dispatch(showLoader());

      try {
        const response = await getLoggedUser();

        if (cancelled) {
          return;
        }

        if (!response?.success) {
          if (response?.status === 401 || response?.status === 403) {
            invalidateSession();
            showLoggedOutToast();
          } else {
            setAuthStatus("unavailable");
            toast.error(
              response?.message || "Unable to verify your session right now.",
            );
          }
          return;
        }

        dispatch(setUser(response.data));

        const [usersResponse, chatsResponse] = await Promise.all([
          getAllUsers(),
          getAllChats(),
        ]);

        if (cancelled) {
          return;
        }

        if (
          usersResponse?.status === 401 ||
          usersResponse?.status === 403 ||
          chatsResponse?.status === 401 ||
          chatsResponse?.status === 403
        ) {
          invalidateSession();
          showLoggedOutToast();
          return;
        }

        if (usersResponse?.success) {
          dispatch(setAllUser(usersResponse.users));
          dispatch(setInitialPresence(usersResponse.users));
        } else {
          toast.error(usersResponse?.message || "Unable to load users.");
        }

        if (chatsResponse?.success) {
          dispatch(setAllChats(chatsResponse.data));
        } else {
          toast.error(chatsResponse?.message || "Unable to load your chats.");
        }

        dispatch(setBootstrapReady(true));
        setAuthStatus("authenticated");
      } catch (error) {
        if (!cancelled) {
          setAuthStatus("unavailable");
          toast.error("Unable to verify your session right now.");
        }
      } finally {
        if (!cancelled) {
          dispatch(hideLoader());
        }
      }
    };

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [bootstrapReady, dispatch, navigate]);

  if (authStatus === "unauthenticated") {
    return null;
  }

  // Keep the current URL's actual page mounted beneath the global loader
  // while session/bootstrap requests are in progress.
  return <Outlet />;
}

export default ProtectedRoute;
