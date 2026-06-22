import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, FileText, FolderOpen, Loader2, Play, Search, Video } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { SecureVideoPlayer } from '@/components/SecureVideoPlayer';
import type { Batch, CourseVideo, Material, MaterialFolder } from '@/types';
import { cn } from '@/lib/utils';

const VIDEO_CARD_THUMBNAIL = '/math-video-thumbnail.svg';
const VIDEO_FOLDER_SEPARATOR = ' > ';

function normalizeBatchName(name?: string | null) {
  return (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function getSpecialBatchType(batch: Batch): 'reasoning' | 'gk' | null {
  const normalized = normalizeBatchName(batch.name);
  const compact = normalized.replace(/\s+/g, '');
  if (normalized.startsWith('reasoning')) return 'reasoning';
  if (normalized.startsWith('general knowledge') || compact.startsWith('generalknowledge') || compact.startsWith('gk')) return 'gk';
  return null;
}

function parseTime(value?: string | null) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function getVideoFolderName(video: CourseVideo) {
  return (video.virtualCollectionName || video.subjectName || '').trim();
}

function getVideoFolderPartsFromPath(path?: string | null) {
  return (path || '').split('>').map(part => part.trim()).filter(Boolean);
}

function getVideoFolderParts(video: CourseVideo) {
  return getVideoFolderPartsFromPath(getVideoFolderName(video));
}

function buildVideoFolderPath(parts: string[]) {
  return parts.join(VIDEO_FOLDER_SEPARATOR);
}

function hasVideoFolderPrefix(parts: string[], prefix: string[]) {
  return prefix.every((part, index) => parts[index] === part);
}

function sortFoldersByName<T extends { name: string }>(folders: T[]) {
  return [...folders].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
}

function StudentVideoCard({
  video,
  isDark,
  onPlay,
}: {
  video: CourseVideo;
  isDark: boolean;
  onPlay: () => void;
}) {
  return (
    <article
      className={cn(
        'relative overflow-hidden rounded-2xl border p-2.5 shadow-[0_4px_24px_rgba(0,0,0,0.22)] sm:p-6',
        isDark
          ? 'border-indigo-950/40 bg-indigo-900 bg-gradient-to-r from-[#17134d] via-[#312E81] to-[#4338CA]'
          : 'border-emerald-900/30 bg-emerald-600 bg-gradient-to-r from-[#064E3B] via-[#059669] to-[#10B981]',
      )}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[linear-gradient(135deg,_rgba(255,255,255,0.13)_0%,_rgba(255,255,255,0.03)_38%,_rgba(255,255,255,0)_70%)]" />
        <div className="absolute -left-10 top-0 h-12 w-[135%] rotate-[8deg] bg-white/[0.06]" />
        <div className="absolute -left-12 top-7 h-6 w-[130%] rotate-[8deg] bg-white/[0.04]" />
        <div className="absolute -right-16 -top-28 h-56 w-56 rounded-full border-[34px] border-white/[0.07]" />
        <div className="absolute right-8 -top-10 h-36 w-36 rounded-full border-[22px] border-white/[0.05]" />
        <div className="absolute -left-10 -bottom-10 h-40 w-40 rounded-full border-[20px] border-white/[0.05]" />
      </div>

      <button
        type="button"
        onClick={onPlay}
        className="relative z-10 flex w-full min-w-0 items-start gap-2.5 text-left sm:items-center sm:gap-4"
      >
        <div className="h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg border border-white/30 bg-white/10 sm:h-20 sm:w-20 sm:rounded-xl">
          <img
            src={VIDEO_CARD_THUMBNAIL}
            alt={`${video.title} thumbnail`}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        </div>

        <div className="min-w-0 flex flex-1 flex-col">
          <p className="line-clamp-2 text-sm font-semibold leading-5 text-white sm:text-lg sm:leading-6">
            {video.title}
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:mt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap gap-2">
              {video.subjectName && (
                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-white/85">
                  {video.subjectName}
                </span>
              )}
              {video.virtualCollectionName && (
                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-white/85">
                  {video.virtualCollectionName}
                </span>
              )}
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/30 shadow-lg backdrop-blur-sm">
              <Play className="h-3.5 w-3.5" />
              Play
            </span>
          </div>
        </div>
      </button>
    </article>
  );
}

export default function StudentBatchDetailPage() {
  const navigate = useNavigate();
  const { batchId } = useParams<{ batchId: string }>();
  const { user } = useAuthStore();
  const { theme } = useTheme();
  const [batch, setBatch] = useState<Batch | null>(null);
  const [videos, setVideos] = useState<CourseVideo[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [materialFolders, setMaterialFolders] = useState<MaterialFolder[]>([]);
  const [loading, setLoading] = useState(true);
  const [videoSearch, setVideoSearch] = useState('');
  const [videoSort, setVideoSort] = useState<'date-added' | 'name'>('date-added');
  const [materialSearch, setMaterialSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'video' | 'group' | 'materials'>('video');
  const [playingVideo, setPlayingVideo] = useState<CourseVideo | null>(null);
  const [openVideoFolder, setOpenVideoFolder] = useState<string | null>(null);
  const [openMaterialFolderId, setOpenMaterialFolderId] = useState<string | null>(null);

  const isDark = theme === 'dark';

  useEffect(() => {
    setOpenVideoFolder(null);
    setOpenMaterialFolderId(null);
  }, [batchId]);

  useEffect(() => {
    if (!batchId) {
      navigate('/dashboard', { replace: true });
      return;
    }

    let active = true;

    (async () => {
      setLoading(true);
      try {
        const applyBatchVideos = (data: unknown) => {
          if (!active) return;
          setVideos((data as CourseVideo[]) || []);
        };

        const [batchData, videoData, materialData, folderData] = await Promise.all([
          api.getBatchById(batchId) as Promise<Batch>,
          api.getCourseVideosByBatchCached(batchId, applyBatchVideos) as Promise<CourseVideo[]>,
          api.getMaterials({ batchId }) as Promise<Material[]>,
          api.getMaterialFolders({ batchId }) as Promise<MaterialFolder[]>,
        ]);

        if (!active) return;
        setBatch(batchData || null);
        applyBatchVideos(videoData || []);
        setMaterials((materialData || []).filter((item) => item.mediaType !== 'video' && item.fileType !== 'video'));
        setMaterialFolders(folderData || []);
      } catch {
        if (!active) return;
        navigate('/dashboard', { replace: true });
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [batchId, navigate]);

  const uniqueVideos = useMemo(
    () => videos.filter((video, index, arr) => {
      const key = video.videoId || video.bunnyId || video.id;
      return arr.findIndex((v) => (v.videoId || v.bunnyId || v.id) === key) === index;
    }),
    [videos],
  );

  const uniqueMaterials = useMemo(
    () => materials.filter((material, index, arr) => {
      const key = material.sourceMaterialId || material.fileUrl || material.signedUrl || material.title;
      return arr.findIndex((m) => (
        m.sourceMaterialId || m.fileUrl || m.signedUrl || m.title
      ) === key) === index;
    }),
    [materials],
  );

  const flatVideos = useMemo(() => {
    const query = videoSearch.trim().toLowerCase();
    return query ? uniqueVideos.filter((video) => video.title.toLowerCase().includes(query)) : uniqueVideos;
  }, [uniqueVideos, videoSearch]);

  const groupedVideos = useMemo(() => {
    const query = videoSearch.trim().toLowerCase();
    const filtered = query ? uniqueVideos.filter((video) => video.title.toLowerCase().includes(query)) : uniqueVideos;

    return [...filtered].sort((a, b) => {
      if (videoSort === 'name') {
        return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      }

      const timeDiff = parseTime(b.assignedAt) - parseTime(a.assignedAt);
      return timeDiff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [uniqueVideos, videoSearch, videoSort]);

  const videoBreadcrumb = useMemo(() => getVideoFolderPartsFromPath(openVideoFolder), [openVideoFolder]);

  const visibleVideoFolders = useMemo(() => {
    const query = videoSearch.trim().toLowerCase();
    if (query) return [];

    const foldersByPath = new Map<string, { name: string; path: string; count: number }>();
    for (const video of uniqueVideos) {
      const parts = getVideoFolderParts(video);
      if (parts.length <= videoBreadcrumb.length) continue;
      if (!hasVideoFolderPrefix(parts, videoBreadcrumb)) continue;

      const childParts = parts.slice(0, videoBreadcrumb.length + 1);
      const path = buildVideoFolderPath(childParts);
      const current = foldersByPath.get(path);
      if (current) current.count += 1;
      else foldersByPath.set(path, { name: parts[videoBreadcrumb.length], path, count: 1 });
    }

    return sortFoldersByName([...foldersByPath.values()]);
  }, [uniqueVideos, videoBreadcrumb, videoSearch]);

  const visibleVideoItems = useMemo(() => {
    if (videoSearch.trim()) return groupedVideos;
    return groupedVideos.filter(video => {
      const parts = getVideoFolderParts(video);
      return buildVideoFolderPath(parts) === buildVideoFolderPath(videoBreadcrumb);
    });
  }, [groupedVideos, videoBreadcrumb, videoSearch]);

  const filteredMaterials = useMemo(() => {
    const query = materialSearch.trim().toLowerCase();
    const filtered = query
      ? uniqueMaterials.filter((material) => material.title.toLowerCase().includes(query))
      : uniqueMaterials;

    return [...filtered].sort((a, b) => {
      const timeDiff = parseTime(b.uploadedAt) - parseTime(a.uploadedAt);
      return timeDiff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
  }, [materialSearch, uniqueMaterials]);

  const materialFolderById = useMemo(() => {
    return materialFolders.reduce<Record<string, MaterialFolder>>((acc, folder) => {
      acc[folder.id] = folder;
      return acc;
    }, {});
  }, [materialFolders]);

  const materialBreadcrumb = useMemo(() => {
    const crumbs: MaterialFolder[] = [];
    let cursor = openMaterialFolderId ? materialFolderById[openMaterialFolderId] : null;
    while (cursor) {
      crumbs.unshift(cursor);
      cursor = cursor.parentFolderId ? materialFolderById[cursor.parentFolderId] : null;
    }
    return crumbs;
  }, [materialFolderById, openMaterialFolderId]);

  const visibleMaterialFolders = useMemo(() => {
    const query = materialSearch.trim();
    if (query) return [];
    return sortFoldersByName(
      materialFolders.filter(folder => (folder.parentFolderId || null) === openMaterialFolderId),
    );
  }, [materialFolders, materialSearch, openMaterialFolderId]);

  const visibleMaterialItems = useMemo(() => {
    if (materialSearch.trim()) return filteredMaterials;
    return filteredMaterials.filter(material => (material.folderId || null) === openMaterialFolderId);
  }, [filteredMaterials, materialSearch, openMaterialFolderId]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!batch) return null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <button
            onClick={() => navigate('/dashboard')}
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back To Dashboard
          </button>

          <div className="mt-3 flex items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground md:text-3xl">{batch.name}</h1>
            {getSpecialBatchType(batch) && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                {getSpecialBatchType(batch) === 'reasoning' ? 'Reasoning' : 'General Knowledge'}
              </span>
            )}
          </div>
        </div>
      </div>

      <section className="rounded-[28px] border border-primary/20 bg-primary/5 p-4 shadow-card sm:p-5">
        <div className="rounded-[24px] border border-border/70 bg-card/80 p-4 sm:p-5">
          <div className="mb-4 grid w-full grid-cols-3 gap-2 rounded-xl border border-border bg-background p-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-semibold transition',
                activeTab === 'video' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
              )}
            >
              Video
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('group')}
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-semibold transition',
                activeTab === 'group' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
              )}
            >
              Group
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('materials')}
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-semibold transition',
                activeTab === 'materials' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
              )}
            >
              Material
            </button>
          </div>

          {activeTab === 'video' ? (
            <>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-foreground sm:text-lg">Video</h2>
              </div>
              <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
                  <p className="text-sm font-semibold text-foreground">Total Videos: {uniqueVideos.length}</p>
                  <label className="relative flex-1 sm:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      value={videoSearch}
                      onChange={(e) => setVideoSearch(e.target.value)}
                      placeholder="Search videos"
                      className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </label>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                {flatVideos.length === 0 ? (
                  <div className="rounded-[24px] border border-dashed border-border bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
                    {uniqueVideos.length === 0 ? 'No videos added to this batch yet.' : 'No videos match your search.'}
                  </div>
                ) : (
                  flatVideos.map((video) => (
                    <StudentVideoCard
                      key={video.id}
                      video={video}
                      isDark={isDark}
                      onPlay={() => setPlayingVideo(video)}
                    />
                  ))
                )}
              </div>
            </>
          ) : activeTab === 'group' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpenVideoFolder(null)}
                  className={cn('text-base font-semibold sm:text-lg', openVideoFolder ? 'text-muted-foreground hover:text-foreground' : 'text-foreground')}
                >
                  Group
                </button>
                {videoBreadcrumb.map((folderName, index) => {
                  const path = buildVideoFolderPath(videoBreadcrumb.slice(0, index + 1));
                  return (
                    <span key={path} className="flex items-center gap-2">
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      <button
                        type="button"
                        onClick={() => setOpenVideoFolder(path)}
                        className={cn('text-base font-semibold sm:text-lg', index === videoBreadcrumb.length - 1 ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
                      >
                        {folderName}
                      </button>
                    </span>
                  );
                })}
              </div>
          <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <p className="text-sm font-semibold text-foreground">Total Videos: {uniqueVideos.length}</p>
              <label className="relative flex-1 sm:max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={videoSearch}
                  onChange={(e) => setVideoSearch(e.target.value)}
                  placeholder="Search videos"
                  className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </label>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="student-batch-video-sort" className="text-xs font-medium text-muted-foreground">Sort</label>
              <select
                id="student-batch-video-sort"
                value={videoSort}
                onChange={(e) => setVideoSort(e.target.value as 'date-added' | 'name')}
                className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="date-added">Date Added</option>
                <option value="name">Name</option>
              </select>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {visibleVideoFolders.map((folder) => {
              return (
                <button
                  key={folder.path}
                  type="button"
                  onClick={() => setOpenVideoFolder(folder.path)}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/30"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FolderOpen className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{folder.name}</span>
                    <span className="text-xs text-muted-foreground">{folder.count} video{folder.count !== 1 ? 's' : ''}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              );
            })}
            {visibleVideoFolders.length === 0 && visibleVideoItems.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-border bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
                {uniqueVideos.length === 0 ? 'No videos added to this batch yet.' : 'No videos match your search.'}
              </div>
            ) : (
              visibleVideoItems.map((video) => (
                <StudentVideoCard
                  key={video.id}
                  video={video}
                  isDark={isDark}
                  onPlay={() => setPlayingVideo(video)}
                />
              ))
            )}
          </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpenMaterialFolderId(null)}
                  className={cn('text-base font-semibold sm:text-lg', openMaterialFolderId ? 'text-muted-foreground hover:text-foreground' : 'text-foreground')}
                >
                  Material
                </button>
                {materialBreadcrumb.map(folder => (
                  <span key={folder.id} className="flex items-center gap-2">
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    <button
                      type="button"
                      onClick={() => setOpenMaterialFolderId(folder.id)}
                      className={cn('text-base font-semibold sm:text-lg', openMaterialFolderId === folder.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
                    >
                      {folder.name}
                    </button>
                  </span>
                ))}
              </div>
          <div className="mt-3 flex flex-col gap-3 rounded-xl border border-border/70 bg-background/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm font-semibold text-foreground">Total Material: {uniqueMaterials.length}</p>
            <label className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={materialSearch}
                onChange={(e) => setMaterialSearch(e.target.value)}
                placeholder="Search material"
                className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </label>
          </div>

          <div className="mt-4 space-y-3">
            {visibleMaterialFolders.map(folder => {
              const itemCount = uniqueMaterials.filter(material => material.folderId === folder.id).length;
              const childCount = materialFolders.filter(child => child.parentFolderId === folder.id).length;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setOpenMaterialFolderId(folder.id)}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 text-left transition-colors hover:bg-muted/30"
                >
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FolderOpen className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{folder.name}</span>
                    <span className="text-xs text-muted-foreground">{itemCount + childCount} item{itemCount + childCount !== 1 ? 's' : ''}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              );
            })}
            {visibleMaterialFolders.length === 0 && visibleMaterialItems.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-border bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
                {uniqueMaterials.length === 0 ? 'No material added to this batch yet.' : 'No material matches your search.'}
              </div>
            ) : (
              visibleMaterialItems.map((material) => (
                <a
                  key={material.id}
                  href={material.signedUrl || material.fileUrl || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 py-3 transition-colors hover:bg-muted/30"
                >
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{material.title}</p>
                    <p className="text-xs text-muted-foreground">{material.fileType?.toUpperCase() || 'FILE'}</p>
                  </div>
                </a>
              ))
            )}
          </div>
            </>
          )}
        </div>
      </section>

      {playingVideo && user && (
        <SecureVideoPlayer
          id={playingVideo.id}
          title={playingVideo.title}
          streamUrl={playingVideo.playbackUrl}
          videoId={playingVideo.videoId}
          localRecord={null}
          userId={user.id}
          watermarkText={user.email || user.student_id || user.id}
          onClose={() => setPlayingVideo(null)}
        />
      )}
    </div>
  );
}
