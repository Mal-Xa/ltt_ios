/**
 * SecureVideoPlayer.tsx
 *
 * Plays a video from either:
 *   • An encrypted local file (offline) — decrypted in memory, never on disk
 *   • The Bunny CDN iframe (online streaming)
 *
 * Security features
 * ─────────────────
 * • PrivacyScreen is enabled for the duration of playback (blocks screenshots
 *   and screen recording on Android / iOS where the OS permits it).
 * • For local playback a native <video> element is used — NOT an iframe —
 *   so the media stays inside the app's own WebView.
 * • The decrypted blob URL is revoked as soon as the player unmounts.
 * • The component refuses to render if decryption fails (wrong device/user).
 */

import { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { X, Loader2, AlertTriangle, WifiOff, Play, Pause,
         Volume2, VolumeX, Maximize, Minimize, RotateCcw } from 'lucide-react';
import { PrivacyScreen } from '@/plugins/privacyScreen';
import { readFile } from '@/services/downloadManager';
import { decryptVideo, deriveVideoKey, getDeviceId } from '@/services/videoEncryption';
import type { VideoRecord } from '@/db/videoDatabase';
import { cn } from '@/lib/utils';
import { isNativeOfflineVideoAvailable, offlineVideoPlugin } from '@/plugins/offlineVideo';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { ScreenOrientation } from '@/plugins/screenOrientation';

/* ─── Props ──────────────────────────────────────────────────────────────── */

interface SecureVideoPlayerProps {
  /** Assignment ID */
  id: string;
  title?: string;
  /** Bunny playback URL (iframe) — used when downloaded === false */
  streamUrl: string;
  videoId?: string;
  /** If non-null, play the encrypted local file instead of the stream */
  localRecord: VideoRecord | null;
  userId: string;
  watermarkText?: string | null;
  onClose: () => void;
}

function formatWatermarkText(text?: string | null) {
  if (!text) return null;
  return text.replace(/@gmail\.com$/i, '');
}

function MovingWatermark({ text }: { text?: string | null }) {
  const displayText = formatWatermarkText(text);
  if (!displayText) return null;

  return (
    <>
      <style>{`
        @keyframes secure-watermark-drift {
          0% { transform: translate(4vw, 6vh); }
          20% { transform: translate(calc(100vw - min(18rem, 68vw)), 10vh); }
          40% { transform: translate(calc(100vw - min(20rem, 72vw)), calc(100dvh - 8rem)); }
          60% { transform: translate(8vw, calc(100dvh - 9rem)); }
          80% { transform: translate(40vw, 42vh); }
          100% { transform: translate(4vw, 6vh); }
        }

        @media (max-width: 640px) {
          @keyframes secure-watermark-drift {
            0% { transform: translate(3vw, 4vh); }
            20% { transform: translate(calc(100vw - min(11rem, 74vw)), 7vh); }
            40% { transform: translate(calc(100vw - min(12rem, 78vw)), calc(100dvh - 6rem)); }
            60% { transform: translate(5vw, calc(100dvh - 7rem)); }
            80% { transform: translate(26vw, 38vh); }
            100% { transform: translate(3vw, 4vh); }
          }
        }
      `}</style>
<div className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none">
  <div
    className="absolute left-0 top-0 max-w-[70vw] overflow-hidden text-ellipsis whitespace-nowrap rounded-full border border-white/5 bg-black/5 px-2 py-0.5 text-[9px] font-semibold tracking-[0.06em] text-white/30 backdrop-blur-[0.3px] sm:max-w-none sm:border-white/10 sm:bg-black/10 sm:px-4 sm:py-1.5 sm:text-sm sm:tracking-[0.28em] sm:text-white/50 sm:backdrop-blur-[1px]"
    style={{
      animation: 'secure-watermark-drift 28s linear infinite',
      willChange: 'transform',
      textShadow: '0 1px 1px rgba(0, 0, 0, 0.4)',
    }}
  >
    {displayText}
  </div>
</div>
    </>
  );
}

/* ─── Component ─────────────────────────────────────────────────────────── */

export function SecureVideoPlayer({
  id,
  title,
  streamUrl,
  videoId,
  localRecord,
  userId,
  watermarkText,
  onClose,
}: SecureVideoPlayerProps) {
  const { user } = useAuthStore();
  const videoRef = useRef<HTMLVideoElement>(null);
  const localPlayerRef = useRef<HTMLDivElement>(null);
  const streamPlayerRef = useRef<HTMLDivElement>(null);
  const lastTapAtRef = useRef(0);
  const [blobUrl, setBlobUrl]       = useState<string | null>(null);
  const [signedStreamUrl, setSignedStreamUrl] = useState<string | null>(null);
  const [iosDirectStreamUrl, setIosDirectStreamUrl] = useState<string | null>(null);
  const [iosFallbackStreamUrl, setIosFallbackStreamUrl] = useState<string | null>(null);
  const [iosFallbackTried, setIosFallbackTried] = useState(false);
  const [iosSourceMode, setIosSourceMode] = useState<'iframe' | 'direct'>('iframe');
  const [iosDirectPlaying, setIosDirectPlaying] = useState(false);
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Custom controls state (only for local <video> element)
  const [playing, setPlaying]       = useState(false);
  const [muted, setMuted]           = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration]     = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  const hideControlsTimer = useRef<ReturnType<typeof setTimeout>>();
  const hasMarkedViewedRef = useRef(false);

  const isLocal = !!localRecord?.downloaded;
  // iOS (Capacitor WKWebView) needs different handling than web/Android:
  //  • Bunny's iframe embed can 403 on Referer/Origin checks inside WKWebView,
  //    so we fall back to a direct <video> CDN URL.
  //  • The native Fullscreen API is unreliable in WKWebView, so fullscreen is
  //    simulated with `playerFullscreen` (CSS) instead of `el.requestFullscreen()`.
  const isNativeIOS = Capacitor.getPlatform() === 'ios';
  const isAppFullscreen = playerFullscreen || !!document.fullscreenElement;

  const lockLandscapeOrientation = () => {
    void ScreenOrientation.lockLandscape().catch(() => {});
  };

  const restorePortraitOrientation = () => {
    void ScreenOrientation.lockPortrait().catch(() => {});
  };

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setPlayerFullscreen(false);
    restorePortraitOrientation();
    onClose();
  };

  useEffect(() => {
    hasMarkedViewedRef.current = false;
  }, [id]);

  useEffect(() => {
    if (user?.role !== 'student') return;
    if (!id || hasMarkedViewedRef.current) return;

    const readyToTrack = isLocal ? !!blobUrl : !!signedStreamUrl;
    if (!readyToTrack) return;

    let cancelled = false;

    (async () => {
      try {
        await api.markVideoAssignmentViewed(id);
        if (!cancelled) hasMarkedViewedRef.current = true;
      } catch {
        // Best-effort analytics; playback should not fail if tracking fails.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [blobUrl, id, isLocal, signedStreamUrl, user?.role]);

  const toggleFullscreen = () => {
    void (async () => {
      if (playerFullscreen || document.fullscreenElement) {
        try {
          if (document.fullscreenElement) {
            await document.exitFullscreen();
          }
        } finally {
          setPlayerFullscreen(false);
          restorePortraitOrientation();
        }
        return;
      }

      const el = isLocal ? localPlayerRef.current : streamPlayerRef.current;
      setPlayerFullscreen(true);
      lockLandscapeOrientation();

      // Skip the native Fullscreen API on iOS — WKWebView support is patchy,
      // so we rely on the CSS-driven `playerFullscreen` state there instead.
      if (!isNativeIOS && el?.requestFullscreen) {
        await el.requestFullscreen();
      }
    })().catch(() => {});
  };

  // ── Privacy screen ────────────────────────────────────────────────────────
  useEffect(() => {
    // Only enable privacy screen for students; disable for admin/coach
    if (user?.role === 'student') {
      PrivacyScreen.enable().catch(() => {});
      return () => { PrivacyScreen.disable().catch(() => {}); };
    } else {
      // Ensure privacy screen is disabled for non-students (admin, coach, etc.)
      PrivacyScreen.disable().catch(() => {});
      return () => { };
    }
  }, [user?.role]);

  // ── Decrypt local file in memory ──────────────────────────────────────────
  useEffect(() => {
    if (!isLocal || !localRecord.localFile) return;

    if (isNativeOfflineVideoAvailable() && offlineVideoPlugin) {
      offlineVideoPlugin.playOfflineVideo({ assignmentId: localRecord.id }).finally(onClose);
      return;
    }

    let revoked = false;
    let createdUrl = '';

    (async () => {
      setDecrypting(true);
      setDecryptError(null);
      try {
        // Read encrypted base-64 blob from private storage
        const base64 = await readFile(localRecord.localPath ?? '', localRecord.localFile!);

        // Derive the device-bound key for this user
        const deviceId = await getDeviceId();
        const key      = await deriveVideoKey(userId, deviceId);

        // Decrypt in memory — plaintext never hits disk
        const plaintext = await decryptVideo(base64, key);

        if (!revoked) {
          const blob = new Blob([plaintext], { type: 'video/mp4' });
          createdUrl = URL.createObjectURL(blob);
          setBlobUrl(createdUrl);
        }
      } catch (err) {
        if (!revoked) {
          const msg = (err as Error).message ?? 'Decryption failed';
          setDecryptError(
            msg.includes('operation-specific') || msg.includes('decrypt')
              ? 'This file cannot be played on this device. It was downloaded on a different account or device.'
              : msg,
          );
        }
      } finally {
        if (!revoked) setDecrypting(false);
      }
    })();

    return () => {
      revoked = true;
      // Revoke the object URL to free memory
      if (createdUrl) URL.revokeObjectURL(createdUrl);
      setBlobUrl(null);
    };
  }, [isLocal, localRecord, onClose, userId]);

  // ── Resolve signed Bunny embed URL ────────────────────────────────────────
  useEffect(() => {
    if (isLocal) return;
    if (!videoId || !userId) {
      setSignedStreamUrl(null);
      setIosDirectStreamUrl(null);
      setStreamError('Secure video configuration is incomplete.');
      setStreamLoading(false);
      return;
    }

    let cancelled = false;

    (async () => {
      setStreamLoading(true);
      setStreamError(null);
      try {
        // Fetch a server-signed Bunny embed URL for every platform.
        // This avoids 403s from unsigned embeds when token auth is enabled.
        const response = await api.getSignedVideoUrl({ videoId, userId });
        if (!cancelled) {
          setSignedStreamUrl(response.url);
          setIosSourceMode('iframe');
          setIosFallbackTried(false);
        }
        // Prefetch direct stream URL on iOS so we can instantly switch source
        // from iframe to direct playback without another round-trip.
        if (!cancelled && isNativeIOS) {
          try {
            const directResponse = await api.getVideoDownloadUrl(videoId);
            if (!cancelled) {
              setIosDirectStreamUrl(directResponse.downloadUrl);
              setIosFallbackStreamUrl(directResponse.fallbackUrl ?? null);
            }
          } catch (prefetchErr) {
            void prefetchErr;
          }
        }
      } catch (err) {
        // iOS-only fallback: try direct URL if signed embed route fails.
        if (!cancelled && isNativeIOS) {
          try {
            const directResponse = await api.getVideoDownloadUrl(videoId);
            if (!cancelled) {
              setSignedStreamUrl(null);
              setIosDirectStreamUrl(directResponse.downloadUrl);
              setIosFallbackStreamUrl(directResponse.fallbackUrl ?? null);
              setIosFallbackTried(false);
              setIosSourceMode('direct');
            }
            return;
          } catch (innerErr) {
            if (!cancelled) {
              setStreamError((innerErr as Error).message || 'Failed to load secure video.');
            }
            return;
          }
        }
        if (!cancelled) {
          setStreamError((err as Error).message || 'Failed to load secure video.');
        }
      } finally {
        if (!cancelled) setStreamLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLocal, isNativeIOS, userId, videoId]);

  useEffect(() => {
    const syncOrientationWithFullscreen = () => {
      const fullscreenElement = document.fullscreenElement;
      const isPlayerFullscreen =
        !!fullscreenElement &&
        ((!!localPlayerRef.current && localPlayerRef.current.contains(fullscreenElement)) ||
          (!!streamPlayerRef.current && streamPlayerRef.current.contains(fullscreenElement)));

      if (isPlayerFullscreen) {
        setPlayerFullscreen(true);
        lockLandscapeOrientation();
        return;
      }

      setPlayerFullscreen(false);
      restorePortraitOrientation();
    };

    const handleNativeVideoFullscreenStart = () => {
      lockLandscapeOrientation();
    };

    const handleNativeVideoFullscreenEnd = () => {
      setPlayerFullscreen(false);
      restorePortraitOrientation();
    };

    const nativeVideoElement = videoRef.current as (HTMLVideoElement & {
      onwebkitbeginfullscreen?: ((this: HTMLVideoElement, ev: Event) => unknown) | null;
      onwebkitendfullscreen?: ((this: HTMLVideoElement, ev: Event) => unknown) | null;
    }) | null;

    restorePortraitOrientation();
    document.addEventListener('fullscreenchange', syncOrientationWithFullscreen);
    document.addEventListener('webkitfullscreenchange', syncOrientationWithFullscreen as EventListener);
    nativeVideoElement?.addEventListener('webkitbeginfullscreen', handleNativeVideoFullscreenStart as EventListener);
    nativeVideoElement?.addEventListener('webkitendfullscreen', handleNativeVideoFullscreenEnd as EventListener);

    return () => {
      document.removeEventListener('fullscreenchange', syncOrientationWithFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncOrientationWithFullscreen as EventListener);
      nativeVideoElement?.removeEventListener('webkitbeginfullscreen', handleNativeVideoFullscreenStart as EventListener);
      nativeVideoElement?.removeEventListener('webkitendfullscreen', handleNativeVideoFullscreenEnd as EventListener);
      setPlayerFullscreen(false);
      restorePortraitOrientation();
    };
  }, [blobUrl]);

  // ── Video element event wiring ────────────────────────────────────────────
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !blobUrl) return;

    const onTimeUpdate = () => setCurrentTime(el.currentTime);
    const onDuration   = () => setDuration(el.duration);
    const onPlay       = () => setPlaying(true);
    const onPause      = () => setPlaying(false);
    const onEnded      = () => { setPlaying(false); setCurrentTime(0); };

    el.addEventListener('timeupdate',      onTimeUpdate);
    el.addEventListener('loadedmetadata',  onDuration);
    el.addEventListener('play',            onPlay);
    el.addEventListener('pause',           onPause);
    el.addEventListener('ended',           onEnded);

    return () => {
      el.removeEventListener('timeupdate',     onTimeUpdate);
      el.removeEventListener('loadedmetadata', onDuration);
      el.removeEventListener('play',           onPlay);
      el.removeEventListener('pause',          onPause);
      el.removeEventListener('ended',          onEnded);
    };
  }, [blobUrl]);

  // ── Auto-hide controls ────────────────────────────────────────────────────
  const resetControlsTimer = () => {
    setShowControls(true);
    clearTimeout(hideControlsTimer.current);
    hideControlsTimer.current = setTimeout(() => {
      if (playing) setShowControls(false);
    }, 3000);
  };
  useEffect(() => () => clearTimeout(hideControlsTimer.current), []);

  // ── Control handlers ──────────────────────────────────────────────────────
  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play(); else el.pause();
    resetControlsTimer();
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = Number(e.target.value);
    setCurrentTime(Number(e.target.value));
  };

  const requestFullscreen = () => {
    toggleFullscreen();
  };

  const handleVideoTap = () => {
    const now = Date.now();
    if (now - lastTapAtRef.current < 280) {
      toggleFullscreen();
      lastTapAtRef.current = 0;
      return;
    }

    lastTapAtRef.current = now;
  };

  // iOS hints for inline playback / AirPlay on the native <video> element.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.setAttribute('webkit-playsinline', 'true');
    el.setAttribute('x-webkit-airplay', 'allow');
  }, []);

  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === ' ' && blobUrl) { e.preventDefault(); togglePlay(); }
      if (e.key === 'ArrowRight' && videoRef.current)
        videoRef.current.currentTime += 10;
      if (e.key === 'ArrowLeft' && videoRef.current)
        videoRef.current.currentTime -= 10;
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobUrl, handleClose]);

  /* ── Render ──────────────────────────────────────────────────────────────── */
  const content = (
    <div
      className="fixed inset-0 z-[100] flex h-[100dvh] min-h-[100svh] flex-col items-center justify-center overflow-hidden bg-black"
      onMouseMove={isLocal ? resetControlsTimer : undefined}
    >
      {/* Header bar */}
      <div className={cn(
        'absolute left-0 right-0 top-0 z-10 flex items-center justify-between gap-3 px-3 py-3 sm:px-4 bg-gradient-to-b from-black/70 to-transparent transition-opacity duration-300',
        (isLocal && !showControls) || playerFullscreen ? 'opacity-0 pointer-events-none' : 'opacity-100',
      )}>
        <div className="flex items-center gap-2">
          {isLocal && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-500/20 border border-green-500/30 text-green-400 text-[10px] font-semibold">
              <WifiOff className="h-2.5 w-2.5" /> Offline
            </span>
          )}
          {title && (
            <p className="text-white/90 text-sm font-medium truncate max-w-[60vw]">{title}</p>
          )}
        </div>
        <button
          onClick={handleClose}
          className="flex items-center gap-1.5 text-white/70 hover:text-white text-sm transition-colors"
        >
          <X className="h-4 w-4" /> Close
        </button>
      </div>

      {/* ── Local playback (decrypted in-memory blob) ─────────────────────── */}
      {isLocal ? (
        <div
          ref={localPlayerRef}
          className={cn(
            'relative flex h-full w-full items-center justify-center bg-black px-2 pb-4 pt-14 sm:px-4 sm:pb-6 sm:pt-16',
            playerFullscreen && 'px-0 pb-0 pt-0 sm:px-0 sm:pb-0 sm:pt-0',
          )}
          onDoubleClick={toggleFullscreen}
          onTouchEnd={handleVideoTap}
        >
          {decrypting && (
            <div className="flex flex-col items-center gap-3 text-white">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm">Decrypting video…</p>
            </div>
          )}

          {decryptError && (
            <div className="flex flex-col items-center gap-4 text-center px-6 max-w-sm">
              <div className="h-14 w-14 rounded-full bg-destructive/20 flex items-center justify-center">
                <AlertTriangle className="h-7 w-7 text-destructive" />
              </div>
              <p className="text-white font-semibold">Cannot play this video</p>
              <p className="text-white/60 text-sm">{decryptError}</p>
              <button onClick={handleClose} className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm hover:bg-white/20">
                Close
              </button>
            </div>
          )}

          {blobUrl && (
            <>
              <MovingWatermark text={watermarkText} />

              {/* Native video element — no external player */}
              <video
                ref={videoRef}
                src={blobUrl}
                className={cn(
                  'max-h-full max-w-full rounded-lg',
                  playerFullscreen && 'h-full w-full rounded-none object-contain',
                )}
                playsInline
                onClick={togglePlay}
                onDoubleClick={toggleFullscreen}
                onTouchEnd={handleVideoTap}
                // Prevent right-click / context menu
                onContextMenu={e => e.preventDefault()}
              />

              {/* Custom controls overlay */}
              <div className={cn(
                'absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-3 pt-8 transition-opacity duration-300 sm:px-4 sm:pb-4',
                showControls ? 'opacity-100' : 'opacity-0',
              )}>
                {/* Progress bar */}
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  value={currentTime}
                  onChange={seek}
                  className="w-full h-1 accent-primary cursor-pointer"
                />
                <div className="flex items-center justify-between mt-2">
                  <div className="flex items-center gap-3">
                    <button onClick={togglePlay} className="text-white hover:text-primary transition-colors">
                      {playing
                        ? <Pause className="h-5 w-5" />
                        : <Play  className="h-5 w-5" />}
                    </button>
                    <button onClick={() => { if (videoRef.current) videoRef.current.currentTime = 0; }} className="text-white/60 hover:text-white">
                      <RotateCcw className="h-4 w-4" />
                    </button>
                    <button onClick={toggleMute} className="text-white/60 hover:text-white">
                      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <span className="text-white/60 text-xs font-mono">
                      {fmtTime(currentTime)} / {fmtTime(duration)}
                    </span>
                  </div>
                  <button onClick={requestFullscreen} className="text-white/60 hover:text-white">
                    {isAppFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        /* ── CDN streaming (Bunny iframe) ───────────────────────────────────── */
        <div
          className={cn(
            'w-full max-w-4xl px-2 pt-14 sm:px-4 sm:pt-16',
            playerFullscreen && 'h-full max-w-none px-0 pt-0 sm:px-0 sm:pt-0',
          )}
        >
          <div
            ref={streamPlayerRef}
            className={cn(
              'relative aspect-video w-full overflow-hidden rounded-lg bg-black shadow-2xl sm:rounded-xl',
              playerFullscreen && 'h-full rounded-none shadow-none [aspect-ratio:auto] sm:rounded-none',
            )}
            onDoubleClick={toggleFullscreen}
            onTouchEnd={handleVideoTap}
          >
            <MovingWatermark text={watermarkText} />
            {streamLoading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black text-white">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="text-sm">Loading secure stream…</p>
              </div>
            )}
            {streamError && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black px-6 text-center text-white">
                <AlertTriangle className="h-8 w-8 text-destructive" />
                <p className="text-base font-semibold">Unable to load this video</p>
                <p className="text-sm text-white/70">{streamError}</p>
              </div>
            )}
            {/* iOS: use native <video> with a CDN direct URL — avoids 403s from
                Bunny's Referer/Origin checks inside a Capacitor WKWebView */}
            {!streamError && isNativeIOS && iosSourceMode === 'direct' && iosDirectStreamUrl && (
              <>
                <video
                  ref={videoRef}
                  src={iosDirectStreamUrl}
                  className="h-full w-full"
                  playsInline
                  autoPlay
                  controls={false}
                  controlsList="nofullscreen noremoteplayback nodownload"
                  disablePictureInPicture
                  disableRemotePlayback
                  onClick={togglePlay}
                  onPlay={() => setIosDirectPlaying(true)}
                  onPause={() => setIosDirectPlaying(false)}
                  onError={() => {
                    if (!iosFallbackTried && iosFallbackStreamUrl && iosFallbackStreamUrl !== iosDirectStreamUrl) {
                      setIosDirectStreamUrl(iosFallbackStreamUrl);
                      setIosFallbackTried(true);
                      return;
                    }
                    if (signedStreamUrl) {
                      setIosSourceMode('iframe');
                      setIosFallbackTried(false);
                      return;
                    }
                    setStreamError('Unable to play this video on iOS. Please try again.');
                  }}
                />
                {!iosDirectPlaying && (
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="absolute inset-0 z-20 flex items-center justify-center bg-black/20"
                    aria-label="Play video"
                  >
                    <span className="rounded-full bg-black/55 p-4 text-white">
                      <Play className="h-7 w-7" />
                    </span>
                  </button>
                )}
              </>
            )}
            {/* Online stream: Bunny iframe with server-signed URL (token + expires) */}
            {!streamError && (!isNativeIOS || iosSourceMode === 'iframe') && signedStreamUrl && (
              <iframe
                src={signedStreamUrl}
                className="w-full h-full"
                allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            )}
            <button
              type="button"
              onClick={requestFullscreen}
              className="absolute bottom-3 right-3 z-30 rounded-full bg-black/55 p-2 text-white/80 transition-colors hover:text-white"
              aria-label="Enter fullscreen"
            >
              {isAppFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === 'undefined') return content;
  return ReactDOM.createPortal(content, document.body);
}
