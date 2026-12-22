const YOUTUBE_VIDEO_ID_RE = /^[\w-]{6,}$/;

export function extractYoutubeVideoId(rawUrl: string): string | null {
  if (!rawUrl) return null;

  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return null;
    }

    const host = url.hostname.toLowerCase();
    let videoId: string | null = null;

    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      videoId = url.pathname.replace(/^\/+/, '').split('/')[0] || null;
    } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      if (url.pathname.startsWith('/embed/')) {
        videoId = url.pathname.split('/embed/')[1]?.split('/')[0] || null;
      } else if (url.pathname.startsWith('/shorts/')) {
        videoId = url.pathname.split('/shorts/')[1]?.split('/')[0] || null;
      } else if (url.pathname.startsWith('/live/')) {
        videoId = url.pathname.split('/live/')[1]?.split('/')[0] || null;
      } else {
        videoId = url.searchParams.get('v');
      }
    }

    if (!videoId || !YOUTUBE_VIDEO_ID_RE.test(videoId)) {
      return null;
    }

    return videoId;
  } catch {
    return null;
  }
}

export function toSafeYoutubeEmbedUrl(
  rawUrl: string,
  options?: { rel?: 0 | 1 }
): string | null {
  const videoId = extractYoutubeVideoId(rawUrl);
  if (!videoId) return null;

  const base = `https://www.youtube-nocookie.com/embed/${videoId}`;
  return options?.rel === 0 ? `${base}?rel=0` : base;
}
