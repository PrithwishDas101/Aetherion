import { useEffect, useRef, useState } from "react";
import { FiPause, FiPlay } from "react-icons/fi";

const formatTime = (value) => {
  const totalSeconds = Math.max(0, Math.floor(Number(value) || 0));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

const VoiceMessagePlayer = ({
  src,
  audioDuration = 0,
  isMyMessage = false,
  className = "",
}) => {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);

  const totalDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0
      ? mediaDuration
      : Number(audioDuration) || 0;

  useEffect(() => {
    const audio = audioRef.current;
    setIsPlaying(false);
    setIsLoading(false);
    setPlaybackError("");
    setCurrentTime(0);
    setMediaDuration(0);
    if (audio) {
      audio.pause();
      audio.load();
    }
  }, [src]);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio || !src) return;

    if (!audio.paused) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    setPlaybackError("");
    setIsLoading(true);
    try {
      // Calling play directly from the button gesture preserves browser
      // autoplay permissions while allowing the browser to fetch the media.
      await audio.play();
      setIsPlaying(true);
    } catch (error) {
      setIsPlaying(false);
      setIsLoading(false);
      setPlaybackError(
        error?.name === "NotAllowedError"
          ? "Tap play again to start audio."
          : "This audio couldn't be played."
      );
    }
  };

  const handleSeek = (event) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;

    const nextTime = Math.min(Math.max(Number(event.target.value), 0), audio.duration);
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const mutedTextClass = isMyMessage ? "text-white/65" : "text-[#737373]";

  return (
    <div
      className={`aetherion-voice-player ${isMyMessage ? "aetherion-voice-player-mine" : "aetherion-voice-player-theirs"} flex w-full min-w-0 items-center gap-3 rounded-xl px-4 py-3 ${className}`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="auto"
        playsInline
        className="absolute h-px w-px opacity-0 pointer-events-none"
        onLoadStart={() => setIsLoading(true)}
        onCanPlay={() => setIsLoading(false)}
        onLoadedMetadata={(event) => {
          const duration = event.currentTarget.duration;
          if (Number.isFinite(duration)) setMediaDuration(duration);
        }}
        onDurationChange={(event) => {
          const duration = event.currentTarget.duration;
          if (Number.isFinite(duration)) setMediaDuration(duration);
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setIsLoading(false);
          setCurrentTime(0);
          if (audioRef.current) audioRef.current.currentTime = 0;
        }}
        onPause={() => {
          setIsPlaying(false);
          setIsLoading(false);
        }}
        onPlay={() => {
          setIsPlaying(true);
          setIsLoading(false);
          setPlaybackError("");
        }}
        onError={() => {
          setIsPlaying(false);
          setIsLoading(false);
          setPlaybackError("Audio unavailable. Try opening it directly.");
        }}
      />

      <button
        type="button"
        data-message-playback-control
        onPointerDown={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void togglePlayback();
        }}
        className="aetherion-voice-play relative z-20 flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-60"
        aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
        aria-busy={isLoading}
      >
        {isPlaying ? <FiPause className="text-base" /> : <FiPlay className="ml-0.5 text-base" />}
      </button>

      <div className="min-w-0 flex-1">
        <div className="relative flex h-9 w-full items-center">
          <div className="pointer-events-none absolute inset-x-0 flex h-full items-center justify-between gap-[3px]">
            {Array.from({ length: 48 }, (_, index) => {
              const height = 5 + Math.round(Math.abs(Math.sin((index + 1) * 12.73) * 19));
              const hasPlayed = (index + 0.5) / 48 <= (totalDuration ? currentTime / totalDuration : 0);
              return (
                <span
                  key={index}
                  className={`aetherion-voice-wave-bar min-w-[2px] flex-1 rounded-full transition-colors ${hasPlayed ? "is-played" : ""}`}
                  style={{ height: `${height}px` }}
                />
              );
            })}
          </div>
          <input
            type="range"
            min="0"
            max={Math.max(totalDuration, 1)}
            step="0.01"
            value={Math.min(currentTime, Math.max(totalDuration, 1))}
            onChange={handleSeek}
            disabled={!totalDuration}
            aria-label="Voice message playback position"
            data-message-playback-control
            onPointerDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
          />
        </div>
        <div className={`mt-1.5 flex items-center justify-between text-[11px] tabular-nums ${mutedTextClass}`}>
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(totalDuration)}</span>
        </div>
        {playbackError ? (
          <p className="mt-1 text-[10px] leading-tight opacity-75" role="status">
            {playbackError}
            {src ? (
              <a
                href={src}
                target="_blank"
                rel="noreferrer"
                className="ml-1 underline underline-offset-2"
                onClick={(event) => event.stopPropagation()}
              >
                Open audio
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
    </div>
  );
};

export default VoiceMessagePlayer;
