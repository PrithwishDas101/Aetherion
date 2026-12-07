import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { FiMic, FiStar } from "react-icons/fi";
import { logSafeClientError } from "../utils/safeLogging.js";
import {
    IoArrowBack,
    IoChevronForward,
    IoPersonAddOutline,
    IoPersonRemoveOutline,
    IoTimeOutline,
    IoPlay,
    IoDocumentTextOutline,
    IoImageOutline,
} from "react-icons/io5";

import Avatar from "../components/Avatar.jsx";
import PresenceIcon from "../components/PresenceIcon.jsx";
import ProfileBanner from "../components/ProfileBanner.jsx";
import Connections from "../components/Connections.jsx";
import MediaViewer from "../components/Camera/MediaViewer.jsx";
import ContactList from "../components/ContactList.jsx";

import {
    getContactProfile,
    getContactProfileMedia,
    getContactProfileStarredMessages,
} from "../apiCalls/contactProfileApi.js";
import { removeContact } from "../apiCalls/contactApi.js";
import { sendContactRequest, } from "../apiCalls/contactRequestApi.js";
import AetherionDayBadge from "../components/AetherionDayBadge.jsx";
import { getEffectivePresenceStatus } from "../utils/presenceStatus.js";
import { setContactProfile } from "../redux/userSlice.js";
import { getAetherionDays, getAetherionDayMilestone, } from "../utils/aetherionDays.js";

const getFullName = (user) => {
    return (
        [user?.firstName, user?.lastName]
            .filter(Boolean)
            .join(" ")
            .trim() || "Unknown user"
    );
};

const getInitials = (user) => {
    const firstName = String(user?.firstName || "").trim();
    const lastName = String(user?.lastName || "").trim();

    if (firstName && lastName) {
        return `${firstName[0]}${lastName[0]}`.toUpperCase();
    }

    if (firstName) {
        return firstName.slice(0, 2).toUpperCase();
    }

    if (lastName) {
        return lastName.slice(0, 2).toUpperCase();
    }

    return "?";
};

const formatDate = (value) => {
    if (!value) {
        return "";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return date.toLocaleDateString([], {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
};

const getDocumentName = (media) => {
    return (
        media?.document?.name ||
        media?.text ||
        "Document"
    );
};

const isVisualMedia = (media) => {
    return (
        media?.type === "image" ||
        media?.type === "video" ||
        media?.type === "gif"
    );
};

const getMediaDateGroup = (value) => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Older";
    }

    const now = new Date();

    const startOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
    );

    const itemDate = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
    );

    const difference =
        startOfToday.getTime() -
        itemDate.getTime();

    const daysAgo = Math.floor(
        difference / (1000 * 60 * 60 * 24),
    );

    if (daysAgo <= 0) {
        return "Today";
    }

    if (daysAgo <= 7) {
        return "Last week";
    }

    if (daysAgo <= 30) {
        return "Last month";
    }

    return "Older";
};

const CONTACT_PROFILE_CACHE_TTL_MS = 2 * 60 * 1000;

const ContactProfile = () => {
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { userId } = useParams();

    const { user, presence, contactProfiles } = useSelector(
        (state) => state.userReducer,
    );

    const cachedProfileEntry = contactProfiles?.[String(userId)];
    const cachedProfileData = cachedProfileEntry?.profileData || null;

    // Seed local state synchronously from Redux so a cached profile never
    // renders the loading screen for even one paint during route navigation.
    const [profileData, setProfileData] = useState(cachedProfileData);
    const [loading, setLoading] = useState(!cachedProfileData);

    const [mediaViewerOpen, setMediaViewerOpen] = useState(false);
    const [mediaViewerIndex, setMediaViewerIndex] = useState(0);
    const [mediaViewerItems, setMediaViewerItems] = useState(null);

    const [allMediaOpen, setAllMediaOpen] = useState(false);
    const [allMediaLoading, setAllMediaLoading] = useState(false);
    const [allMedia, setAllMedia] = useState([]);
    const [allMediaTab, setAllMediaTab] = useState("media");

    const [starredOpen, setStarredOpen] = useState(false);
    const [starredLoading, setStarredLoading] = useState(false);
    const [starredMessages, setStarredMessages] = useState([]);
    const [starredTotal, setStarredTotal] = useState(0);

    const [showRemoveContactModal, setShowRemoveContactModal] = useState(false);
    const [isRemovingContact, setIsRemovingContact] = useState(false);
    const [isSendingContactRequest, setIsSendingContactRequest] = useState(false);

    useEffect(() => {
        let cancelled = false;
        const cacheEntry = contactProfiles?.[String(userId)];
        const cachedProfileData = cacheEntry?.profileData;
        const cachedAt = Number(cacheEntry?.fetchedAt || 0);
        const cacheIsFresh =
            cachedProfileData &&
            Date.now() - cachedAt < CONTACT_PROFILE_CACHE_TTL_MS;

        if (cachedProfileData) {
            // Render cached profile data immediately. Navigation should never
            // block on a profile request once we already know this profile.
            setProfileData(cachedProfileData);
            setLoading(false);
        } else {
            setProfileData(null);
            setLoading(true);
        }

        if (cacheIsFresh) {
            return () => {
                cancelled = true;
            };
        }

        const loadProfile = async () => {
            try {
                const response = await getContactProfile(userId);

                if (cancelled) {
                    return;
                }

                if (!response?.success) {
                    // Keep cached data visible if a background refresh fails.
                    if (cachedProfileData) {
                        logSafeClientError("Refresh contact profile", response);
                        return;
                    }

                    toast.error(
                        response?.message ||
                        "Unable to load this profile.",
                    );

                    navigate(-1);
                    return;
                }

                dispatch(
                    setContactProfile({
                        userId,
                        profileData: response.data,
                    }),
                );

                setProfileData(response.data);
                setLoading(false);
            } catch (error) {
                if (cancelled) {
                    return;
                }

                logSafeClientError("Load contact profile", error);

                if (cachedProfileData) {
                    return;
                }

                toast.error("Unable to load this profile.");
                navigate(-1);
            }
        };

        loadProfile();

        return () => {
            cancelled = true;
        };
    }, [contactProfiles, dispatch, navigate, userId]);

    const profile = profileData?.profile;

    const fullName = useMemo(
        () => getFullName(profile),
        [profile],
    );

    const initials = useMemo(
        () => getInitials(profile),
        [profile],
    );

    const livePresence = presence?.[String(userId)];

    const presenceStatus = useMemo(() => {
        if (!profile) {
            return "off_planet";
        }

        return getEffectivePresenceStatus({
            user: {
                ...profile,
                publicPresenceStatus:
                    profile.effectivePresenceStatus ||
                    profile.publicPresenceStatus,
            },
            livePresence,
        });
    }, [profile, livePresence]);

    const aetherionDays = useMemo(
        () => getAetherionDays(profile?.createdAt),
        [profile?.createdAt],
    );

    const aetherionMilestone = useMemo(
        () => getAetherionDayMilestone(aetherionDays),
        [aetherionDays],
    );

    const media = Array.isArray(profileData?.media)
        ? profileData.media
        : [];

    const mediaTotal = Number(
        profileData?.mediaTotal ?? media.length,
    );

    const visualMedia = useMemo(
        () => media.filter(isVisualMedia),
        [media],
    );

    const starredChronological = useMemo(
        () => [...starredMessages].sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
        ),
        [starredMessages],
    );

    const starredVisualMedia = useMemo(
        () => starredChronological.filter(isVisualMedia),
        [starredChronological],
    );

    const groupedAllMedia = useMemo(() => {
        const source = allMedia.filter((item) =>
            allMediaTab === "media"
                ? isVisualMedia(item)
                : item?.type === "document",
        );

        const groups = {
            Today: [],
            "Last week": [],
            "Last month": [],
            Older: [],
        };

        source.forEach((item) => {
            const group = getMediaDateGroup(
                item.createdAt,
            );

            groups[group].push(item);
        });

        return Object.entries(groups).filter(
            ([, items]) => items.length > 0,
        );
    }, [allMedia, allMediaTab]);

    const openMediaViewer = (mediaItem) => {
        const index = visualMedia.findIndex(
            (item) => item?._id === mediaItem?._id,
        );

        if (index < 0) {
            return;
        }

        setMediaViewerItems(visualMedia);
        setMediaViewerIndex(index);
        setMediaViewerOpen(true);
    };

    const closeMediaViewer = () => {
        setMediaViewerOpen(false);
        setMediaViewerItems(null);
    };

    const openAllMedia = async () => {
        setAllMediaOpen(true);

        if (allMedia.length > 0) {
            return;
        }

        setAllMediaLoading(true);

        try {
            const response =
                await getContactProfileMedia(userId);

            if (!response?.success) {
                toast.error(
                    response?.message ||
                    "Unable to load media.",
                );

                setAllMediaOpen(false);
                return;
            }

            setAllMedia(
                Array.isArray(response.data?.media)
                    ? response.data.media
                    : [],
            );
        } catch (error) {
            logSafeClientError("Load all contact media", error);

            toast.error("Unable to load media.");
            setAllMediaOpen(false);
        } finally {
            setAllMediaLoading(false);
        }
    };

    const openAllMediaItem = (item) => {
        if (!isVisualMedia(item)) {
            return;
        }

        const index = allMedia.findIndex(
            (mediaItem) => mediaItem?._id === item?._id,
        );

        if (index < 0) {
            return;
        }

        const allVisualMedia = allMedia.filter(
            isVisualMedia,
        );

        const visualIndex = allVisualMedia.findIndex(
            (mediaItem) => mediaItem?._id === item?._id,
        );

        if (visualIndex < 0) {
            return;
        }

        setAllMediaOpen(false);

        setMediaViewerItems(allVisualMedia);
        setMediaViewerIndex(visualIndex);

        setMediaViewerOpen(true);

        setAllMediaTab("media");
    };

    const openStarred = async () => {
        setStarredOpen(true);
        setStarredLoading(true);

        try {
            const response = await getContactProfileStarredMessages(userId);

            if (!response?.success) {
                toast.error(
                    response?.message || "Unable to load starred messages.",
                );
                setStarredMessages([]);
                setStarredTotal(0);
                return;
            }

            setStarredMessages(
                Array.isArray(response.data?.starred)
                    ? response.data.starred
                    : [],
            );
            setStarredTotal(Number(response.data?.total) || 0);
        } catch (error) {
            logSafeClientError("Load starred messages", error);
            toast.error("Unable to load starred messages.");
            setStarredMessages([]);
            setStarredTotal(0);
        } finally {
            setStarredLoading(false);
        }
    };

    const openStarredItem = (item) => {
        if (!isVisualMedia(item)) return;

        const index = starredVisualMedia.findIndex(
            (mediaItem) => String(mediaItem._id) === String(item._id),
        );

        if (index < 0) return;

        setStarredOpen(false);
        setMediaViewerItems(starredVisualMedia);
        setMediaViewerIndex(index);
        setMediaViewerOpen(true);
    };

    const handleRemoveContact = async () => {
        if (!profile?._id || isRemovingContact) {
            return;
        }

        setIsRemovingContact(true);

        try {
            const response = await removeContact(
                profile._id,
            );

            if (!response?.success) {
                toast.error(
                    response?.message ||
                    "Couldn't remove this contact.",
                );

                return;
            }

            setProfileData((current) => {
                if (!current) {
                    return current;
                }

                return {
                    ...current,
                    isContact: false,
                    contactStatus: "none",
                };
            });

            setShowRemoveContactModal(false);

            toast.success("Contact removed.");
        } catch (error) {
            logSafeClientError("Remove contact", error);

            toast.error(
                "Couldn't remove this contact.",
            );
        } finally {
            setIsRemovingContact(false);
        }
    };

    const handleSendContactRequest = async () => {
        if (
            !profile?._id ||
            isSendingContactRequest ||
            profileData?.contactStatus === "outgoing_pending" ||
            profileData?.contactStatus === "contact"
        ) {
            return;
        }

        setIsSendingContactRequest(true);

        try {
            const response = await sendContactRequest(
                profile._id,
            );

            if (!response?.success) {
                if (
                    response?.code ===
                    "REQUEST_ALREADY_SENT"
                ) {
                    setProfileData((current) => {
                        if (!current) {
                            return current;
                        }

                        return {
                            ...current,
                            contactStatus: "outgoing_pending",
                            isContact: false,
                        };
                    });

                    toast("Contact request already sent.");
                    return;
                }

                if (
                    response?.code ===
                    "INCOMING_REQUEST_EXISTS"
                ) {
                    toast(
                        "This user already sent you a contact request.",
                    );
                    return;
                }

                if (
                    response?.code ===
                    "ALREADY_CONTACT"
                ) {
                    setProfileData((current) => {
                        if (!current) {
                            return current;
                        }

                        return {
                            ...current,
                            contactStatus: "contact",
                            isContact: true,
                        };
                    });

                    toast(
                        "This user is already a contact.",
                    );
                    return;
                }

                toast.error(
                    response?.message ||
                    "Couldn't send contact request.",
                );

                return;
            }

            setProfileData((current) => {
                if (!current) {
                    return current;
                }

                return {
                    ...current,
                    contactStatus: "outgoing_pending",
                    isContact: false,
                };
            });

            toast.success(
                "Contact request sent.",
            );
        } catch (error) {
            logSafeClientError("Send contact request", error);

            toast.error(
                "Couldn't send contact request.",
            );
        } finally {
            setIsSendingContactRequest(false);
        }
    };

    if (loading) {
        return (
            <div className="aetherion-contact-profile-page flex min-h-screen items-center justify-center bg-[#0b100c]">
                <div className="text-sm text-[#626960]">
                    Loading profile...
                </div>
            </div>
        );
    }

    if (!profile) {
        return (
            <div className="aetherion-contact-profile-page flex min-h-screen items-center justify-center bg-[#0b100c]">
                <div className="text-sm text-[#626960]">
                    Profile unavailable.
                </div>
            </div>
        );
    }

    return (
        <div className="aetherion-contact-profile-page min-h-screen bg-[#0b100c] text-[#f1eee8]">
            <main className="w-full px-4 py-7 sm:px-7 sm:py-10 lg:px-10">
                <div className="w-full">

                    {/* BANNER */}
                    <div className="relative">
                        <ProfileBanner
                            bannerUrl={profile.profileBanner}
                            editMode={false}
                            showAction={false}
                        />

                        {/* BACK BUTTON */}
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="absolute left-1 top-2 z-30 flex h-10 w-10 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95 sm:left-1 sm:top-2"
                            aria-label="Go back"
                            title="Go back"
                        >
                            <IoArrowBack className="text-lg" />
                        </button>

                        {/* CONTACT ACTION */}
                        <div className="absolute right-2 top-2 z-30 sm:right-3 sm:top-3">

                            {/* ALREADY A CONTACT */}
                            {profileData?.contactStatus === "contact" && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowRemoveContactModal(true)
                                    }
                                    className="group flex h-10 w-10 items-center justify-center rounded-full text-white transition active:scale-95"
                                    aria-label="Remove contact"
                                    title="Remove contact"
                                >
                                    <IoPersonRemoveOutline
                                        className="text-lg transition-colors duration-200 group-hover:text-red-400"
                                    />
                                </button>
                            )}

                            {/* OUTGOING REQUEST SENT */}
                            {profileData?.contactStatus === "outgoing_pending" && (
                                <button
                                    type="button"
                                    disabled
                                    className="flex h-10 w-10 cursor-default items-center justify-center rounded-full text-[#858d84]"
                                    aria-label="Contact request sent"
                                    title="Contact request sent"
                                >
                                    <IoTimeOutline className="text-lg" />
                                </button>
                            )}

                            {/* NO CONTACT / NO OUTGOING REQUEST */}
                            {profileData?.contactStatus !== "contact" &&
                                profileData?.contactStatus !== "outgoing_pending" && (
                                    <button
                                        type="button"
                                        onClick={handleSendContactRequest}
                                        disabled={isSendingContactRequest}
                                        className="group flex h-10 w-10 items-center justify-center rounded-full text-white transition active:scale-95"
                                        aria-label="Send contact request"
                                        title="Add contact"
                                    >
                                        <IoPersonAddOutline
                                            className="text-lg transition-colors duration-200 group-hover:text-[#5af48b]"
                                        />
                                    </button>
                                )}

                        </div>
                    </div>

                    {/* PROFILE CONTENT */}
                    <div className="relative px-5 pb-10 sm:px-8 sm:pb-12 lg:px-10 lg:pb-14">

                        {/* AVATAR */}
                        <div className="relative min-h-[6rem] sm:min-h-[6.5rem] lg:min-h-[7rem]">
                            <div className="absolute left-0 top-0 z-10 -translate-y-16 sm:-translate-y-20">
                                <Avatar
                                    profilePic={profile.profilePic}
                                    initials={initials}
                                    alt={fullName}
                                    decoration={profile.avatarDecoration}
                                    size="lg"
                                    avatarClassName="border-4 border-[#0b100c] bg-[#151a16] font-serif font-bold text-[#D2F25E]"
                                >
                                    <div className="absolute bottom-1 right-1 z-20 flex h-6 w-6 items-center justify-center rounded-full border-[2px] border-[#111317] bg-[#131613] shadow-md">
                                        <PresenceIcon
                                            status={presenceStatus}
                                            size="small"
                                        />
                                    </div>
                                </Avatar>
                            </div>

                            {/* STATUS */}
                            {profile.customStatus?.trim() && (
                                <div className="absolute left-[7.5rem] right-0 -top-[8px] z-20 sm:left-[8.5rem] lg:left-[9.5rem]">
                                    <div className="flex min-w-0 items-start">

                                        {/* CONNECTOR DOTS */}
                                        <div className="mr-1 mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#1a1c1a]" />
                                        <div className="mr-1.5 mt-4 h-3 w-3 shrink-0 rounded-full bg-[#1a1c1a]" />

                                        {/* READ-ONLY STATUS BUBBLE */}
                                        <div className="aetherion-contact-profile-status min-w-0 max-w-[calc(100vw-9rem)] rounded-[1.35rem] rounded-bl-md border border-white/[0.1] bg-white/[0.035] px-4 py-2.5 text-left text-sm leading-5 text-[#d4d7d1] shadow-[0_8px_30px_rgba(0,0,0,0.2),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl sm:max-w-[calc(100vw-10rem)] lg:max-w-[28rem]">
                                            <span className="block max-h-[3.75rem] overflow-hidden break-all">
                                                {profile.customStatus}
                                            </span>
                                        </div>

                                    </div>
                                </div>
                            )}

                        </div>

                        {/* IDENTITY */}
                        <div className="-mt-4 max-w-3xl">
                            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                                {fullName}
                            </h2>

                            <p className="mt-1.5 break-words text-sm text-[#b5b8b3]">
                                {profile.email}

                                {profile.pronouns?.trim() && (
                                    <>
                                        {" • "}
                                        {profile.pronouns}
                                    </>
                                )}
                            </p>
                        </div>

                        {/* MEDIA */}
                        <section className="mt-8">

                            <div
                                role="button"
                                tabIndex={0}
                                onClick={openAllMedia}
                                onKeyDown={(event) => {
                                    if (
                                        event.key === "Enter" ||
                                        event.key === " "
                                    ) {
                                        event.preventDefault();
                                        openAllMedia();
                                    }
                                }}
                                className="cursor-pointer"
                            >
                                <div className="flex items-center justify-between">
                                    <h2 className="text-sm font-semibold text-[#f1eee8]">
                                        Media and files
                                    </h2>

                                    <div className="flex items-center gap-1 text-xs font-medium text-[#858d84]">
                                        <span>
                                            {mediaTotal}
                                        </span>

                                        <IoChevronForward className="text-sm" />
                                    </div>
                                </div>

                                {mediaTotal > 0 && (
                                    <div className="mt-3 overflow-hidden rounded-2xl bg-[#0b100c] transition">
                                        <div className="scrollbar-aetherion flex gap-2 overflow-x-auto p-2">
                                            {media.map(
                                                (
                                                    item,
                                                    index,
                                                ) => {
                                                    const visual =
                                                        isVisualMedia(
                                                            item,
                                                        );

                                                    const visibilityClass =
                                                        index >=
                                                            15
                                                            ? "hidden lg:flex"
                                                            : index >=
                                                                10
                                                                ? "hidden sm:flex"
                                                                : "flex";

                                                    return (
                                                        <div
                                                            key={
                                                                item._id
                                                            }
                                                            role={
                                                                visual
                                                                    ? "button"
                                                                    : undefined
                                                            }
                                                            tabIndex={
                                                                visual
                                                                    ? 0
                                                                    : undefined
                                                            }
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                if (
                                                                    visual
                                                                ) {
                                                                    event.stopPropagation();

                                                                    openMediaViewer(
                                                                        item,
                                                                    );
                                                                } else {
                                                                    openAllMedia();
                                                                }
                                                            }}
                                                            onKeyDown={(
                                                                event,
                                                            ) => {
                                                                if (
                                                                    visual &&
                                                                    (
                                                                        event.key ===
                                                                        "Enter" ||
                                                                        event.key ===
                                                                        " "
                                                                    )
                                                                ) {
                                                                    event.preventDefault();
                                                                    event.stopPropagation();

                                                                    openMediaViewer(
                                                                        item,
                                                                    );
                                                                }
                                                            }}
                                                            className={`${visibilityClass} group relative aspect-square shrink-0 basis-[22%] overflow-hidden rounded-xl bg-[#151a16] sm:basis-[18%] lg:basis-[14%]`}
                                                        >
                                                            {item.type ===
                                                                "image" ||
                                                                item.type ===
                                                                "gif" ? (
                                                                <img
                                                                    src={
                                                                        item.mediaUrl
                                                                    }
                                                                    alt=""
                                                                    className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                                                                    loading="lazy"
                                                                />
                                                            ) : item.type ===
                                                                "video" ? (
                                                                <>
                                                                    <video
                                                                        src={
                                                                            item.mediaUrl
                                                                        }
                                                                        className="h-full w-full object-cover"
                                                                        muted
                                                                        playsInline
                                                                        preload="metadata"
                                                                    />

                                                                    <div className="absolute inset-0 flex items-center justify-center bg-black/15">
                                                                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                                                                            <IoPlay className="text-base" />
                                                                        </div>
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-2 text-center">
                                                                    <IoDocumentTextOutline className="text-xl text-[#858d84]" />

                                                                    <span className="line-clamp-2 text-[10px] text-[#aeb5ac]">
                                                                        {getDocumentName(
                                                                            item,
                                                                        )}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                },
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </section>

                        {/* STARRED */}
                        <section className="mt-3">
                            <button
                                type="button"
                                onClick={openStarred}
                                className="flex w-full items-center justify-between rounded-2xl border border-white/[0.06] bg-white/[0.025] px-4 py-3.5 text-left transition hover:border-white/[0.1] hover:bg-white/[0.045] active:scale-[0.995]"
                            >
                                <span className="flex items-center gap-3">
                                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#d8f45a]/[0.08] text-[#d8f45a]">
                                        <FiStar className="text-base" />
                                    </span>
                                    <span className="text-sm font-semibold text-[#f1eee8]">
                                        Starred
                                    </span>
                                </span>
                                <IoChevronForward className="text-sm text-[#858d84]" />
                            </button>
                        </section>

                        {/* PROFILE INFORMATION */}

                        <div className="mt-8 border-t border-white/[0.06] pt-8">
                            <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-14">

                                {/* LEFT — BIO + MEMBER SINCE + DAYS */}
                                <div className="min-w-0">

                                    {/* BIO */}
                                    <div>
                                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#8d918c]">
                                            Bio
                                        </p>

                                        <p className="mt-3 max-w-3xl whitespace-pre-wrap break-words text-sm leading-6 text-[#d0d2ce]">
                                            {profile.bio?.trim() ? (
                                                profile.bio
                                            ) : (
                                                <span className="text-[#777b76]">
                                                    No bio yet.
                                                </span>
                                            )}
                                        </p>
                                    </div>

                                    {/* MEMBER SINCE + DAYS */}
                                    <div className="space-y-5 pt-4">

                                        {/* MEMBER SINCE */}
                                        <div>
                                            <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/35">
                                                Member Since
                                            </p>

                                            <div className="mt-2 flex items-center gap-2.5 text-sm text-white/65">
                                                <div className="flex h-7 w-7 items-center justify-center rounded-full">
                                                    <img
                                                        src="/favicon.png"
                                                        alt="Aetherion"
                                                        className="h-15 w-15 object-contain"
                                                    />
                                                </div>

                                                <span>
                                                    {profile.createdAt
                                                        ? new Date(
                                                            profile.createdAt,
                                                        ).toLocaleDateString(
                                                            undefined,
                                                            {
                                                                month: "short",
                                                                day: "numeric",
                                                                year: "numeric",
                                                            },
                                                        )
                                                        : "—"}
                                                </span>
                                            </div>
                                        </div>

                                        {/* DAYS ON AETHERION */}
                                        <div>
                                            <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/35">
                                                Days on Aetherion
                                            </p>

                                            <div className="mt-1 flex items-center">
                                                <span className="text-sm font-medium text-white/80">
                                                    {aetherionDays}{" "}
                                                    {aetherionDays === 1
                                                        ? "day"
                                                        : "days"}
                                                </span>

                                                {aetherionMilestone && (
                                                    <AetherionDayBadge
                                                        milestone={
                                                            aetherionMilestone
                                                        }
                                                        size="small"
                                                    />
                                                )}
                                            </div>
                                        </div>

                                    </div>
                                </div>

                                {/* RIGHT — CONNECTIONS */}
                                <div className="min-w-0">
                                    <p className="text-sm font-medium text-[#bebdbc]">
                                        Connections
                                    </p>

                                    {profile.connections?.length > 0 ? (
                                        <Connections
                                            connections={profile.connections}
                                            readOnly
                                        />
                                    ) : (
                                        <div className="border-l border-white/[0.08] pl-4 mt-3">
                                            <p className="text-sm text-[#777b76]">
                                                No connections
                                            </p>
                                        </div>
                                    )}
                                </div>

                            </div>
                        </div>

                    </div>

                    {/* CONTACTS */}
                    <section
                        id="contact-profile-contacts"
                        className="pt-8"
                    >
                        <div className="-mt-6 mx-5 border-t border-white/[0.06] pt-8 sm:mx-8 lg:mx-10">
                            <ContactList
                                ownerId={profile?._id}
                                isOwnProfile={false}
                            />
                        </div>
                    </section>

                </div>
            </main>

            {/* ALL MEDIA MODAL */}
            {allMediaOpen && (
                <div className="aetherion-contact-profile-all-media-modal fixed inset-0 z-[80] bg-[#0b100c]">
                    <div className="flex h-full flex-col">
                        {/* HEADER */}
                        <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.06] px-4 py-4 sm:px-6">
                            <button
                                type="button"
                                onClick={() =>
                                    setAllMediaOpen(false)
                                }
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#aeb5aa] transition hover:text-white"
                                aria-label="Back"
                            >
                                <IoArrowBack className="text-lg" />
                            </button>

                            <div className="min-w-0">
                                <h2 className="text-base font-semibold text-[#f1eee8]">
                                    All Media
                                </h2>

                                <p className="mt-0.5 text-xs text-[#626960]">
                                    {mediaTotal} shared items
                                </p>
                            </div>
                        </div>

                        {/* TABS */}
                        <div className="flex border-b border-[#d8f45a]/10">
                            <button
                                type="button"
                                onClick={() => setAllMediaTab("media")}
                                className={`flex flex-1 items-center justify-center py-3 text-sm font-semibold transition ${allMediaTab === "media"
                                    ? "border-b-2 border-[#c1e344] text-[#d8f45a]"
                                    : "text-[#858d84] hover:text-[#f1eee8]"
                                    }`}
                            >
                                Media
                            </button>

                            <button
                                type="button"
                                onClick={() => setAllMediaTab("docs")}
                                className={`flex flex-1 items-center justify-center py-3 text-sm font-semibold transition ${allMediaTab === "docs"
                                    ? "border-b-2 border-[#d8f45a] text-[#d8f45a]"
                                    : "text-[#858d84] hover:text-[#f1eee8]"
                                    }`}
                            >
                                Docs
                            </button>
                        </div>

                        {/* CONTENT */}
                        <div className="scrollbar-aetherion flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                            {allMediaLoading ? (
                                <div className="flex min-h-[40vh] items-center justify-center">
                                    <p className="text-sm text-[#626960]">
                                        Loading...
                                    </p>
                                </div>
                            ) : groupedAllMedia.length ===
                                0 ? (
                                <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
                                    {allMediaTab ===
                                        "media" ? (
                                        <IoImageOutline className="text-3xl text-[#454c45]" />
                                    ) : (
                                        <IoDocumentTextOutline className="text-3xl text-[#454c45]" />
                                    )}

                                    <p className="mt-3 text-sm text-[#626960]">
                                        No{" "}
                                        {allMediaTab ===
                                            "media"
                                            ? "media"
                                            : "documents"}{" "}
                                        shared yet.
                                    </p>
                                </div>
                            ) : (
                                <div className="mx-auto w-full max-w-6xl space-y-8">
                                    {groupedAllMedia.map(
                                        ([
                                            groupName,
                                            items,
                                        ]) => (
                                            <section
                                                key={
                                                    groupName
                                                }
                                            >
                                                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#626960]">
                                                    {
                                                        groupName
                                                    }
                                                </h3>

                                                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                                                    {items.map(
                                                        (
                                                            item,
                                                        ) => {
                                                            const visual =
                                                                isVisualMedia(
                                                                    item,
                                                                );

                                                            return (
                                                                <button
                                                                    key={
                                                                        item._id
                                                                    }
                                                                    type="button"
                                                                    disabled={
                                                                        !visual
                                                                    }
                                                                    onClick={() =>
                                                                        openAllMediaItem(
                                                                            item,
                                                                        )
                                                                    }
                                                                    className={`group relative aspect-square overflow-hidden rounded-xl bg-[#151a16] ${visual
                                                                        ? "cursor-pointer"
                                                                        : "cursor-default"
                                                                        }`}
                                                                >
                                                                    {visual &&
                                                                        item.mediaUrl ? (
                                                                        <>
                                                                            <img
                                                                                src={
                                                                                    item.mediaUrl
                                                                                }
                                                                                alt="Shared media"
                                                                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                                                            />

                                                                            {item.type ===
                                                                                "video" && (
                                                                                    <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                                                                                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
                                                                                            <IoPlay className="ml-0.5 text-sm" />
                                                                                        </span>
                                                                                    </div>
                                                                                )}

                                                                            {item.type ===
                                                                                "gif" && (
                                                                                    <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                                                                                        GIF
                                                                                    </span>
                                                                                )}
                                                                        </>
                                                                    ) : (
                                                                        <div className="flex h-full flex-col items-center justify-center gap-3 px-3">
                                                                            <IoDocumentTextOutline className="text-2xl text-[#777f76]" />

                                                                            <p className="line-clamp-3 text-center text-[10px] leading-4 text-[#858d84]">
                                                                                {getDocumentName(
                                                                                    item,
                                                                                )}
                                                                            </p>
                                                                        </div>
                                                                    )}
                                                                </button>
                                                            );
                                                        },
                                                    )}
                                                </div>
                                            </section>
                                        ),
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* STARRED MESSAGES */}
            {starredOpen && (
                <div className="aetherion-contact-profile-all-media-modal fixed inset-0 z-[90] bg-[#0b100c]">
                    <div className="flex h-full flex-col">
                        <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.06] px-4 py-4 sm:px-6">
                            <button
                                type="button"
                                onClick={() => setStarredOpen(false)}
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#aeb5aa] transition hover:text-white"
                                aria-label="Back to profile"
                            >
                                <IoArrowBack className="text-lg" />
                            </button>

                            <div className="min-w-0">
                                <h2 className="text-base font-semibold text-[#f1eee8]">
                                    Starred
                                </h2>
                                <p className="mt-0.5 text-xs text-[#626960]">
                                    {starredTotal} shared items · oldest first
                                </p>
                            </div>
                            <FiStar className="ml-auto mr-1 text-[#d8f45a]" />
                        </div>

                        <div className="scrollbar-aetherion flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                            {starredLoading ? (
                                <div className="flex min-h-[40vh] items-center justify-center">
                                    <p className="text-sm text-[#626960]">Loading...</p>
                                </div>
                            ) : starredChronological.length === 0 ? (
                                <div className="flex min-h-[40vh] flex-col items-center justify-center text-center">
                                    <FiStar className="text-3xl text-[#454c45]" />
                                    <p className="mt-3 text-sm text-[#858d84]">No starred messages yet.</p>
                                    <p className="mt-1 max-w-xs text-xs text-[#626960]">
                                        Star messages, voice notes, photos, GIFs or videos to keep them here.
                                    </p>
                                </div>
                            ) : (
                                <div className="mx-auto w-full max-w-3xl space-y-2">
                                    {starredChronological.map((item) => {
                                        const sender = item.sender && typeof item.sender === "object"
                                            ? item.sender
                                            : null;
                                        const senderId = sender?._id || item.sender;
                                        const senderName = String(senderId) === String(user?._id)
                                            ? "You"
                                            : [sender?.firstName, sender?.lastName].filter(Boolean).join(" ") || fullName;
                                        const reply = item.replyTo;
                                        const replySender = reply?.sender && typeof reply.sender === "object"
                                            ? reply.sender
                                            : null;
                                        const replySenderId = replySender?._id || reply?.sender;
                                        const replySenderName = String(replySenderId) === String(user?._id)
                                            ? "You"
                                            : [replySender?.firstName, replySender?.lastName].filter(Boolean).join(" ") || fullName;
                                        const replyDeletedForMe = reply?.deletedFor?.some(
                                            (id) => String(id) === String(user?._id),
                                        );
                                        const replyPreview = reply?.deletedForEveryone
                                            ? "Message deleted for everyone"
                                            : replyDeletedForMe
                                                ? "Message deleted for you"
                                                : reply?.text?.trim() || (
                                                reply?.type === "image" ? "Photo" :
                                                reply?.type === "video" ? "Video" :
                                                reply?.type === "gif" ? "GIF" :
                                                reply?.type === "document" ? reply?.document?.name || "Document" :
                                                reply?.type === "poll" ? "Poll" :
                                                reply?.type === "location" ? "Location" :
                                                reply?.type === "contact" ? "Contact" :
                                                reply?.type === "audio" ? "Voice message" : ""
                                            );
                                        const itemPreview = item.text?.trim() || (
                                            item.type === "image" ? "Photo" :
                                            item.type === "video" ? "Video" :
                                            item.type === "gif" ? "GIF" :
                                            item.type === "document" ? item.document?.name || "Document" :
                                            item.type === "poll" ? "Poll" :
                                            item.type === "location" ? "Location" :
                                            item.type === "contact" ? "Contact" :
                                            item.type === "audio" ? "Voice message" : "Message"
                                        );
                                        const createdLabel = item.createdAt
                                            ? new Date(item.createdAt).toLocaleString(undefined, {
                                                month: "short",
                                                day: "numeric",
                                                year: "numeric",
                                                hour: "numeric",
                                                minute: "2-digit",
                                            })
                                            : "";

                                        return (
                                            <button
                                                key={item._id}
                                                type="button"
                                                onClick={() => openStarredItem(item)}
                                                disabled={!isVisualMedia(item)}
                                                className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3 text-left transition hover:border-white/[0.1] hover:bg-white/[0.045] disabled:cursor-default"
                                            >
                                                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#151a16]">
                                                    {item.type === "image" || item.type === "gif" ? (
                                                        <img src={item.mediaUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                                                    ) : item.type === "video" ? (
                                                        <>
                                                            <video src={item.mediaUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                                                            <IoPlay className="absolute text-xl text-white drop-shadow" />
                                                        </>
                                                    ) : item.type === "audio" ? (
                                                        <FiMic className="text-lg text-[#d8f45a]" />
                                                    ) : (
                                                        <FiStar className="text-lg text-[#d8f45a]" />
                                                    )}
                                                    {item.type === "gif" && (
                                                        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 py-0.5 text-[8px] font-bold text-white">GIF</span>
                                                    )}
                                                </div>

                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                        <span className="text-xs font-semibold text-[#d8f45a]">{senderName}</span>
                                                        <span className="text-[10px] text-[#626960]">{createdLabel}</span>
                                                    </div>

                                                    {reply && (
                                                        <div className="mt-1 truncate border-l-2 border-[#879b82] pl-2 text-[10px] text-[#858d84]">
                                                            Replied to {replySenderName}: {replyPreview}
                                                        </div>
                                                    )}

                                                    <p className="mt-1 line-clamp-2 break-words text-sm text-[#e1e4dc]">
                                                        {itemPreview}
                                                    </p>
                                                </div>

                                                {isVisualMedia(item) && (
                                                    <IoChevronForward className="shrink-0 text-sm text-[#626960]" />
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* MEDIA VIEWER */}
            {mediaViewerOpen &&
                (mediaViewerItems || visualMedia).length > 0 && (
                    <MediaViewer
                        mediaItems={mediaViewerItems || visualMedia}
                        initialIndex={
                            mediaViewerIndex
                        }
                        onClose={closeMediaViewer}
                        currentUser={null}
                        otherUser={profile}
                    />
                )}

            {/* REMOVE CONTACT CONFIRMATION */}
            {showRemoveContactModal && (
                <div
                    className="aetherion-contact-profile-remove-modal fixed inset-0 z-[100] flex items-center justify-center bg-black/60 px-5"
                    onClick={() => {
                        if (!isRemovingContact) {
                            setShowRemoveContactModal(false);
                        }
                    }}
                >
                    <div
                        className="w-full max-w-[350px] overflow-hidden rounded-2xl border border-white/10 bg-[#111711] shadow-[0_24px_70px_rgba(0,0,0,0.5)]"
                        onClick={(event) =>
                            event.stopPropagation()
                        }
                    >
                        {/* Red accent */}
                        <div className="h-[3px] w-full bg-red-500/80" />

                        <div className="p-5">
                            {/* Header */}
                            <div className="flex items-start gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
                                    <IoPersonRemoveOutline className="h-[17px] w-[17px]" />
                                </div>

                                <div className="min-w-0">
                                    <h2 className="text-[16px] font-semibold text-[#f1eee8]">
                                        Remove contact?
                                    </h2>

                                    <p className="mt-1 text-[13px] leading-5 text-[#8f998b]">
                                        Remove{" "}
                                        <span className="font-medium text-[#c9cec5]">
                                            {fullName}
                                        </span>{" "}
                                        from your contacts?
                                    </p>
                                </div>
                            </div>

                            {/* Actions */}
                            <div className="mt-5 flex gap-2">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setShowRemoveContactModal(false)
                                    }
                                    disabled={isRemovingContact}
                                    className="flex-1 rounded-xl border border-white/10 bg-[#151c15] px-4 py-2.5 text-sm font-medium text-[#c9cec5] transition hover:bg-[#1c261c] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Cancel
                                </button>

                                <button
                                    type="button"
                                    onClick={handleRemoveContact}
                                    disabled={isRemovingContact}
                                    className="flex-1 rounded-xl bg-red-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-400 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    {isRemovingContact
                                        ? "Removing..."
                                        : "Remove contact"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ContactProfile;