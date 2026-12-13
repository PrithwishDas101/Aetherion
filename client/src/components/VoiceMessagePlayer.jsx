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
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(0);

  const totalDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0
      ? mediaDuration
      : Number(audioDuration) || 0;

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setMediaDuration(0);
  }, [src]);

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
      return;
    }

    audio.pause();
    setIsPlaying(false);
  };

  const handleSeek = (event) => {
    const audio = audioRef.current;
    if (!audio || !totalDuration) return;

    const nextTime = Number(event.target.value);
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const mutedTextClass = isMyMessage ? "text-white/60" : "text-[#737373]";

  return (
    <div
      className={`aetherion-voice-player ${isMyMessage ? "aetherion-voice-player-mine" : "aetherion-voice-player-theirs"} flex w-[min(440px,78vw)] min-w-0 max-w-none items-center gap-3 rounded-xl px-3.5 py-3 ${className}`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        className="hidden"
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
          setCurrentTime(0);
          if (audioRef.current) audioRef.current.currentTime = 0;
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      <button
        type="button"
        data-message-playback-control
        onPointerDown={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          togglePlayback();
        }}
        className="aetherion-voice-play relative z-20 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition active:scale-95"
        aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
      >
        {isPlaying ? <FiPause className="text-base" /> : <FiPlay className="ml-0.5 text-base" />}
      </button>

      <div className="min-w-0 flex-1">
        <div className="relative flex h-7 w-full items-center">
          <div className="pointer-events-none absolute inset-x-0 flex h-full items-center justify-between gap-[3px]">
            {Array.from({ length: 32 }, (_, index) => {
              const height = 5 + Math.round(Math.abs(Math.sin((index + 1) * 12.73) * 17));
              const hasPlayed = (index + 0.5) / 32 <= (totalDuration ? currentTime / totalDuration : 0);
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
            step="0.05"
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
        <div className={`mt-1.5 flex items-center justify-between text-[10px] tabular-nums ${mutedTextClass}`}>
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(totalDuration)}</span>
        </div>
      </div>
    </div>
  );
};

export default VoiceMessagePlayer;
