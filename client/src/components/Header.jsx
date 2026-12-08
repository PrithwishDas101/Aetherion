import React, { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  FiLogOut,
  FiMoon,
  FiSearch,
  FiSun,
  FiUser,
  FiUserPlus,
  FiUsers,
} from "react-icons/fi";

import socket from "../sockets/socket.js";

import {
  getContactRequestCount,
} from "../apiCalls/contactRequestApi.js";

import Avatar from "./Avatar.jsx";
import { logoutUser } from "../apiCalls/authApi.js";

function Header() {
  const { user } = useSelector((state) => state.userReducer);

  const navigate = useNavigate();

  const [showProfileHint, setShowProfileHint] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [contactRequestCount, setContactRequestCount] = useState(0);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("aetherion-auth-theme") === "night" ? "night" : "warm";
    } catch {
      return "warm";
    }
  });

  const profileMenuRef = useRef(null);

  const commandShortcut = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

  useEffect(() => {
    const syncTheme = (event) => {
      if (event.detail === "warm" || event.detail === "night") {
        setTheme(event.detail);
      }
    };

    window.addEventListener("aetherion-theme-change", syncTheme);
    return () => window.removeEventListener("aetherion-theme-change", syncTheme);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.aetherionTheme = theme;
    try {
      localStorage.setItem("aetherion-auth-theme", theme);
    } catch {
      // Keep the in-memory theme working if storage is unavailable.
    }

    window.dispatchEvent(
      new CustomEvent("aetherion-theme-change", { detail: theme }),
    );
  }, [theme]);

  const toggleTheme = () => setTheme((current) => current === "night" ? "warm" : "night");

  useEffect(() => {
    if (!user?._id) {
      return;
    }

    const hintKey = `aetherion_profile_hint_seen_${user._id}`;
    const hasSeenHint = localStorage.getItem(hintKey);

    if (!hasSeenHint) {
      setShowProfileHint(true);
    }
  }, [user?._id]);

  // Close profile menu when clicking outside
  useEffect(() => {
    const handlePointerDown = (event) => {
      if (
        showProfileMenu &&
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target)
      ) {
        setShowProfileMenu(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [showProfileMenu]);

  // Close profile menu with Escape
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setShowProfileMenu(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!user?._id) {
      setContactRequestCount(0);
      return;
    }

    let cancelled = false;

    const loadRequestCount = async () => {
      const response =
        await getContactRequestCount();

      if (cancelled) {
        return;
      }

      if (response?.success) {
        setContactRequestCount(
          Number(response.count) || 0,
        );
      }
    };

    loadRequestCount();

    const handleIncomingRequest = () => {
      setContactRequestCount(
        (current) => current + 1,
      );
    };

    const handleRequestCountDelta = ({ delta = 0 } = {}) => {
      setContactRequestCount((current) => {
        const nextValue = current + Number(delta || 0);
        return Math.max(nextValue, 0);
      });
    };

    socket.on(
      "contact-request-received",
      handleIncomingRequest,
    );

    socket.on(
      "contact-request-count-updated",
      handleRequestCountDelta,
    );

    return () => {
      cancelled = true;

      socket.off(
        "contact-request-received",
        handleIncomingRequest,
      );

      socket.off(
        "contact-request-count-updated",
        handleRequestCountDelta,
      );
    };
  }, [user?._id]);

  const dismissProfileHint = () => {
    if (!user?._id) {
      return;
    }

    localStorage.setItem(
      `aetherion_profile_hint_seen_${user._id}`,
      "true"
    );

    setShowProfileHint(false);
  };

  const handleProfileClick = () => {
    dismissProfileHint();
    setShowProfileMenu(false);
    navigate("/profile");
  };

  const handleRequestsClick = () => {
    setShowProfileMenu(false);
    navigate("/requests");
  };

  const handleContactsClick = () => {
    setShowProfileMenu(false);
    navigate("/contacts");
  };

  const handleCommandPaletteClick = () => {
    setShowProfileMenu(false);
    window.dispatchEvent(new CustomEvent("aetherion-open-command-palette"));
  };

  const handleLogout = async () => {
    setShowLogoutConfirm(false);
    setShowProfileMenu(false);

    // End the realtime session before removing the current user's token.
    socket.auth = { token: null };
    socket.disconnect();

    await logoutUser();

    navigate("/login", { replace: true });
  };

  return (
    <>
      <header className="aetherion-topbar relative z-20 flex w-full shrink-0 items-center justify-between border-b border-[#E5E5E5] px-4 py-3 sm:px-7 lg:px-9">
        {/* App logo */}
        <div className="aetherion-brand flex items-center">
          <img
            src="/favicon.png"
            alt="Aetherion logo"
            className="aetherion-brand-mark mr-3 h-10 w-10 object-contain transition-transform duration-300"
          />

          <span className="aetherion-brand-name text-[19px] font-semibold tracking-[-0.045em] text-[#171717] sm:text-[21px]">
            Aetherion
          </span>
        </div>

        {/* Logged-in user profile */}
        <div
          ref={profileMenuRef}
          className="relative flex items-center gap-[5px]"
        >
          {/* User name — desktop only */}
          <div className="aetherion-profile-name mr-3 hidden text-[13px] font-medium text-[#404040] sm:block">
            {user?.firstName} {user?.lastName}
          </div>

          {/* Profile avatar */}
          <button
            type="button"
            onClick={() => {
              dismissProfileHint();
              setShowProfileMenu((prev) => !prev);
            }}
            className={`aetherion-profile-trigger relative cursor-pointer rounded-full transition active:scale-95 ${showProfileHint
              ? "z-[60] ring-4 ring-[#171717]/40 shadow-[0_0_25px_rgba(0,0,0,0.6)]"
              : ""
              }`}
            aria-label="Open profile menu"
            aria-haspopup="menu"
            aria-expanded={showProfileMenu}
          >
            <Avatar
              profilePic={user?.profilePic}
              initials={`${user?.firstName?.[0] || ""}${user?.lastName?.[0] || ""}`}
              alt={`${user?.firstName || ""} ${user?.lastName || ""}`.trim() || "Profile"}
              decoration={user?.avatarDecoration}
              size="xs"
              avatarClassName="bg-[#171717] text-[#FFFFFF] font-bold sm:h-10 sm:w-10 sm:text-base"
            />
          </button>

          {/* PROFILE DROPDOWN */}
          <div
            className={`absolute right-0 top-full z-50 mt-3 origin-top-right transition-all duration-300 ease-out ${showProfileMenu
              ? "pointer-events-auto translate-y-0 opacity-100"
              : "pointer-events-none -translate-y-2 opacity-0"
              }`}
          >
            <div className="aetherion-profile-menu w-[250px] rounded-2xl border border-white/10 bg-[#FFFFFF]/95 p-2 shadow-2xl backdrop-blur-md sm:w-[270px]">
              {/* User info */}
              <div className="flex items-center gap-3 rounded-xl bg-[#F5F5F5] px-3 py-3">
                <Avatar
                  profilePic={user?.profilePic}
                  initials={`${user?.firstName?.[0] || ""}${user?.lastName?.[0] || ""}`}
                  alt="Profile"
                  decoration={user?.avatarDecoration}
                  size="xs"
                  avatarClassName="bg-[#171717] text-[#FFFFFF] font-bold"
                />

                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#171717]">
                    {user?.firstName} {user?.lastName}
                  </p>

                  <p className="mt-0.5 truncate text-xs text-[#737373]">
                    {user?.email}
                  </p>
                </div>
              </div>

              {/* Desktop command palette shortcut */}
              <button
                type="button"
                role="menuitem"
                onClick={handleCommandPaletteClick}
                className="aetherion-profile-menu-item aetherion-menu-search mt-2 hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition active:scale-[0.98] lg:flex"
                aria-label={`Open quick search with ${commandShortcut}`}
              >
                <FiSearch className="h-[18px] w-[18px] shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>Quick search</span>
                  <span className="mt-0.5 text-[11px] font-normal opacity-70">
                    Pages, people & conversations
                  </span>
                </span>
                <kbd className="rounded-md border border-current/15 bg-black/[0.035] px-1.5 py-1 text-[10px] font-semibold tracking-wide opacity-75">
                  {commandShortcut}
                </kbd>
              </button>

              {/* Theme preference */}
              <button
                type="button"
                role="menuitem"
                onClick={toggleTheme}
                className="aetherion-profile-menu-item aetherion-menu-appearance aetherion-theme-menu-item mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium"
                aria-label={theme === "night" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {theme === "night" ? <FiSun className="h-[18px] w-[18px]" /> : <FiMoon className="h-[18px] w-[18px]" />}
                <span>{theme === "night" ? "Light appearance" : "Dark appearance"}</span>
              </button>

              {/* Profile */}
              <button
                type="button"
                onClick={handleProfileClick}
                className="aetherion-profile-menu-item aetherion-menu-profile mt-2 flex w-full items-center gap-3 rounded-xl bg-[#F5F5F5] px-3 py-3 text-left text-sm font-medium text-[#404040] transition active:scale-[0.98]"
              >
                <FiUser className="h-[18px] w-[18px]" />

                <span>Profile</span>
              </button>

              {/* Divider */}
              <div className="my-2 h-px bg-white/10" />

              {/* Requests */}
              <button
                type="button"
                onClick={handleRequestsClick}
                className="aetherion-profile-menu-item aetherion-menu-requests mt-2 flex w-full items-center justify-between rounded-xl bg-[#000000] px-3 py-3 text-left text-sm font-medium text-[#404040] transition active:scale-[0.98]"
              >
                <span className="flex items-center gap-3">
                  <FiUserPlus className="h-[18px] w-[18px]" />

                  <span>Requests</span>
                </span>

                {contactRequestCount > 0 && (
                  <span className="flex min-w-[22px] items-center justify-center rounded-full bg-[#171717] px-1.5 py-0.5 text-[10px] font-bold text-[#FFFFFF]">
                    {contactRequestCount > 99
                      ? "99+"
                      : contactRequestCount}
                  </span>
                )}
              </button>

              {/* Contacts */}
              <button
                type="button"
                onClick={handleContactsClick}
                className="aetherion-profile-menu-item aetherion-menu-contacts mt-2 flex w-full items-center gap-3 rounded-xl bg-[#F5F5F5] px-3 py-3 text-left text-sm font-medium text-[#404040] transition active:scale-[0.98]"
              >
                <FiUsers className="h-[18px] w-[18px]" />
                <span>Contacts</span>
              </button>

              {/* Divider */}
              <div className="my-2 h-px bg-white/10" />

              {/* Logout */}
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                className="aetherion-profile-menu-item aetherion-profile-menu-logout flex w-full items-center gap-3 rounded-xl bg-[#F5F5F5] px-3 py-3 text-left text-sm font-medium transition active:scale-[0.98]"
              >
                <FiLogOut className="h-[18px] w-[18px]" />

                <span>Log out</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* LOGOUT CONFIRMATION */}
      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-5"
          onClick={() => setShowLogoutConfirm(false)}
        >
          <div
            className="w-full max-w-[350px] overflow-hidden rounded-2xl border border-white/10 bg-[#F7F7F5] shadow-[0_24px_70px_rgba(0,0,0,0.5)]"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Red accent */}
            <div className="h-[3px] w-full bg-red-500/80" />

            <div className="p-5">
              {/* Header */}
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
                  <FiLogOut className="h-[17px] w-[17px]" />
                </div>

                <div className="min-w-0">
                  <h2 className="text-[16px] font-semibold text-[#171717]">
                    Log out of Aetherion?
                  </h2>

                  <p className="mt-1 text-[13px] leading-5 text-[#737373]">
                    You'll need to log in again to continue.
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogoutConfirm(false)}
                  className="flex-1 rounded-xl border border-white/10 bg-[#F5F5F5] px-4 py-2.5 text-sm font-medium text-[#737373] transition hover:bg-[#F5F5F5] active:scale-[0.98]"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-400 active:scale-[0.98]"
                >
                  Log out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PROFILE ONBOARDING SPOTLIGHT */}
      {showProfileHint && (
        <>
          {/* Dark overlay */}
          <div
            className="fixed inset-0 z-40 bg-black/70 backdrop-blur-[1.5px]"
            onClick={dismissProfileHint}
          />

          {/* Coach mark */}
          <div className="fixed right-5 top-[4.7rem] z-[70] w-[270px] sm:right-8 sm:w-[300px]">
            {/* Tooltip */}
            <div className="relative rounded-[14px] border border-[#E5E5E5] bg-[#F7F7F5]/95 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-md">
              {/* Pointer */}
              <div className="absolute -top-2 right-5 h-4 w-4 rotate-45 border-l border-t border-[#E5E5E5] bg-[#F7F7F5]" />

              <div className="relative">
                <p className="text-sm font-semibold tracking-wide text-[#171717]">
                  Your profile is here
                </p>

                <p className="mt-2 text-[13px] leading-5 text-[#737373]">
                  Tap your profile picture anytime to view or edit your profile.
                </p>

                <div className="mt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={dismissProfileHint}
                    className="rounded-lg bg-[#171717] px-4 py-2 text-xs font-bold text-[#FFFFFF] shadow-sm transition hover:bg-[#333333] active:scale-95"
                  >
                    Got it
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export default Header;