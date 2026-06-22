import { useEffect, useMemo, useState } from 'react';
import { api } from '@/services/api';
import type { Batch, CourseVideo, Material, MaterialFolder, VideoAssignmentViews, VideoViewStudent } from '@/types';
import { SecureVideoPlayer } from '@/components/SecureVideoPlayer';
import { useAuthStore } from '@/stores/authStore';
import {
  BookOpen,
  FolderOpen,
  Video,
  FileText,
  ChevronRight,
  ChevronDown,
  Loader2,
  ArrowLeft,
  ExternalLink,
  Eye,
  Users,
  X,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type ExpandedState = Record<string, boolean>;

function getStudentInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'S';
}

function StudentList({ students, emptyLabel, showViewedAt }: {
  students: VideoViewStudent[];
  emptyLabel: string;
  showViewedAt?: boolean;
}) {
  if (students.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }

  return (
    <div className="space-y-2">
      {students.map(student => (
        <div key={student.id} className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/70 px-3 py-2.5">
          {student.avatar ? (
            <img src={student.avatar} alt={student.name} className="h-10 w-10 rounded-full object-cover shrink-0" />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary shrink-0">
              {getStudentInitials(student.name)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground truncate">{student.name}</p>
            <p className="text-xs text-muted-foreground truncate">
              {student.student_id || student.email || 'Student'}
            </p>
            {showViewedAt && student.viewedAt && (
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Viewed {new Date(student.viewedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function VideoViewsModal({
  video,
  data,
  loading,
  activeTab,
  onTabChange,
  onClose,
}: {
  video: CourseVideo | null;
  data: VideoAssignmentViews | null;
  loading: boolean;
  activeTab: 'viewed' | 'not_viewed';
  onTabChange: (tab: 'viewed' | 'not_viewed') => void;
  onClose: () => void;
}) {
  if (!video) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <div
        className="flex h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-elevated sm:h-auto sm:max-h-[85dvh] sm:rounded-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Video Views</p>
            <h2 className="mt-1 text-lg font-bold text-foreground truncate">{video.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{data?.batch.name || 'Loading batch...'}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Users className="h-4 w-4" />
                <span className="text-sm font-medium">Classroom</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">{data?.classroomCount ?? '...'}</p>
            </div>
            <div className="rounded-xl border border-border bg-background/60 p-4">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Eye className="h-4 w-4" />
                <span className="text-sm font-medium">Total Views</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground sm:text-3xl">{data?.totalViews ?? '...'}</p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="sticky top-0 z-10 flex items-center gap-6 border-b border-border bg-card/95 backdrop-blur">
              <button
                onClick={() => onTabChange('viewed')}
                className={cn(
                  'pb-2 text-sm font-semibold transition-colors',
                  activeTab === 'viewed' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground',
                )}
              >
                Viewed
              </button>
              <button
                onClick={() => onTabChange('not_viewed')}
                className={cn(
                  'pb-2 text-sm font-semibold transition-colors',
                  activeTab === 'not_viewed' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground',
                )}
              >
                Not Viewed
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : activeTab === 'viewed' ? (
              <StudentList
                students={data?.viewedStudents ?? []}
                emptyLabel="No students have viewed this video yet."
                showViewedAt
              />
            ) : (
              <StudentList
                students={data?.notViewedStudents ?? []}
                emptyLabel="Everyone in this batch has viewed the video."
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function BatchCard({
  batch,
  selected,
  onClick,
}: {
  batch: Batch;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full text-left rounded-xl border p-4 transition-all',
        selected
          ? 'border-primary bg-primary/5 shadow-card'
          : 'border-border bg-card hover:border-primary/30 hover:bg-muted/30',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{batch.name}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{batch.year ? `Year ${batch.year}` : 'Batch'}</p>
        </div>
        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
      </div>
    </button>
  );
}

export default function BatchPreviewPage() {
  const { user } = useAuthStore();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(true);

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [videos, setVideos] = useState<CourseVideo[]>([]);
  const [folders, setFolders] = useState<MaterialFolder[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);

  const [openCollections, setOpenCollections] = useState<ExpandedState>({});
  const [openFolders, setOpenFolders] = useState<ExpandedState>({});
  const [selectedViewsVideo, setSelectedViewsVideo] = useState<CourseVideo | null>(null);
  const [videoViews, setVideoViews] = useState<VideoAssignmentViews | null>(null);
  const [loadingVideoViews, setLoadingVideoViews] = useState(false);
  const [activeViewsTab, setActiveViewsTab] = useState<'viewed' | 'not_viewed'>('viewed');
  const [playingVideo, setPlayingVideo] = useState<CourseVideo | null>(null);
  const [removingVideoId, setRemovingVideoId] = useState<string | null>(null);
  const [removingCollection, setRemovingCollection] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    const loadBatches = async () => {
      setLoadingBatches(true);
      try {
        const data = await api.getBatches() as Batch[];
        setBatches(data);
      } catch {
        setBatches([]);
      } finally {
        setLoadingBatches(false);
      }
    };

    loadBatches();
  }, []);

  useEffect(() => {
    if (!selectedBatchId) {
      setVideos([]);
      setFolders([]);
      setMaterials([]);
      return;
    }

    const loadPreview = async () => {
      setLoadingPreview(true);
      try {
        const [v, f, m] = await Promise.all([
          api.getCourseVideosByBatch(selectedBatchId) as Promise<CourseVideo[]>,
          api.getMaterialFolders({ batchId: selectedBatchId }) as Promise<MaterialFolder[]>,
          api.getMaterials({ batchId: selectedBatchId }) as Promise<Material[]>,
        ]);

        setVideos(v ?? []);
        setFolders(f ?? []);
        setMaterials(m ?? []);
      } catch {
        setVideos([]);
        setFolders([]);
        setMaterials([]);
      } finally {
        setLoadingPreview(false);
      }
    };

    loadPreview();
  }, [selectedBatchId]);

  const selectedBatch = batches.find(b => b.id === selectedBatchId) ?? null;

  const videoCollections = useMemo(() => {
    return videos.reduce<Record<string, CourseVideo[]>>((acc, video) => {
      const key = video.virtualCollectionName || video.subjectName || 'General';
      (acc[key] = acc[key] || []).push(video);
      return acc;
    }, {});
  }, [videos]);

  const foldersByParent = useMemo(() => {
    return folders.reduce<Record<string, MaterialFolder[]>>((acc, folder) => {
      const key = folder.parentFolderId ?? 'root';
      (acc[key] = acc[key] || []).push(folder);
      return acc;
    }, {});
  }, [folders]);

  const materialsByFolder = useMemo(() => {
    return materials.reduce<Record<string, Material[]>>((acc, material) => {
      const key = material.folderId ?? 'root';
      (acc[key] = acc[key] || []).push(material);
      return acc;
    }, {});
  }, [materials]);

  const toggleCollection = (name: string) => {
    setOpenCollections(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const toggleFolder = (id: string) => {
    setOpenFolders(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const openViewsModal = async (video: CourseVideo) => {
    setSelectedViewsVideo(video);
    setVideoViews(null);
    setActiveViewsTab('viewed');
    setLoadingVideoViews(true);
    try {
      const data = await api.getVideoAssignmentViews(video.id) as VideoAssignmentViews;
      setVideoViews(data);
    } catch {
      setVideoViews({
        assignmentId: video.id,
        batch: { id: video.batchId, name: selectedBatch?.name || 'Batch' },
        classroomCount: 0,
        totalViews: 0,
        viewedStudents: [],
        notViewedStudents: [],
      });
    } finally {
      setLoadingVideoViews(false);
    }
  };

  const removeVideoFromBatch = async (video: CourseVideo) => {
    if (!confirm(`Remove "${video.title}" from this batch?`)) return;

    setRemovingVideoId(video.id);
    try {
      await api.deleteVideoAssignment(video.id);
      setVideos(prev => prev.filter(item => item.id !== video.id));
      showToast('Video removed from batch');
    } finally {
      setRemovingVideoId(null);
    }
  };

  const removeCollectionFromBatch = async (collection: string, items: CourseVideo[]) => {
    if (!items.length) return;
    if (!confirm(`Remove the entire "${collection}" collection from this batch?`)) return;

    setRemovingCollection(collection);
    try {
      await Promise.all(items.map(video => api.deleteVideoAssignment(video.id)));
      const idsToRemove = new Set(items.map(video => video.id));
      setVideos(prev => prev.filter(video => !idsToRemove.has(video.id)));
      setOpenCollections(prev => ({ ...prev, [collection]: false }));
      showToast(`Collection removed from batch`);
    } finally {
      setRemovingCollection(null);
    }
  };

  const renderFolderTree = (parentId: string | null, depth = 0): React.ReactNode => {
    const key = parentId ?? 'root';
    const childFolders = foldersByParent[key] ?? [];
    const childMaterials = materialsByFolder[key] ?? [];

    return (
      <div className={cn('space-y-2', depth > 0 && 'pl-4 border-l border-border/60')}>
        {childFolders.map(folder => {
          const folderChildren = (foldersByParent[folder.id] ?? []).length + (materialsByFolder[folder.id] ?? []).length;
          const expanded = openFolders[folder.id] ?? true;

          return (
            <div key={folder.id} className="rounded-lg border border-border/70 bg-card/60">
              <button
                onClick={() => toggleFolder(folder.id)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FolderOpen className="h-4 w-4 text-amber-500 shrink-0" />
                  <span className="text-sm font-medium text-foreground truncate">{folder.name}</span>
                </span>
                <span className="inline-flex items-center gap-2 shrink-0">
                  <span className="text-[10px] text-muted-foreground">{folderChildren}</span>
                  {expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                </span>
              </button>

              {expanded && (
                <div className="px-3 pb-3">
                  {renderFolderTree(folder.id, depth + 1)}
                </div>
              )}
            </div>
          );
        })}

        {childMaterials.map(material => (
          <a
            key={material.id}
            href={material.fileUrl ?? undefined}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/70 px-3 py-2 hover:bg-muted/40 transition-colors"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-blue-500 shrink-0" />
              <span className="text-sm text-foreground truncate">{material.title}</span>
            </span>
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          </a>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Batch Preview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Select a batch to view its videos and materials by collection and folder.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="lg:col-span-1 bg-card rounded-xl border border-border/50 p-3 h-fit">
          <div className="flex items-center gap-2 px-1 pb-1">
            <BookOpen className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">Batches</h2>
          </div>

          {loadingBatches ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : batches.length === 0 ? (
            <p className="text-xs text-muted-foreground px-1 py-2">No batches found.</p>
          ) : (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-2 lg:overflow-visible lg:pb-0">
              {batches.map(batch => (
                <div key={batch.id} className="min-w-[220px] lg:min-w-0">
                  <BatchCard
                    batch={batch}
                    selected={selectedBatchId === batch.id}
                    onClick={() => setSelectedBatchId(batch.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-card rounded-xl border border-border/50 p-4">
          {!selectedBatch ? (
            <div className="h-full min-h-[360px] flex flex-col items-center justify-center text-center">
              <BookOpen className="h-8 w-8 text-muted-foreground mb-2" />
              <p className="text-sm font-medium text-foreground">Select a batch to preview</p>
              <p className="text-xs text-muted-foreground mt-1">Videos and materials will appear here with structure.</p>
            </div>
          ) : loadingPreview ? (
            <div className="h-full min-h-[360px] flex items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedBatchId(null)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border text-xs text-foreground hover:bg-muted transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </button>
                <h2 className="text-base font-bold text-foreground">{selectedBatch.name}</h2>
              </div>

              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <Video className="h-4 w-4 text-purple-500" />
                  <h3 className="text-sm font-semibold text-foreground">Videos by Collection</h3>
                </div>

                {Object.keys(videoCollections).length === 0 ? (
                  <p className="text-xs text-muted-foreground">No videos assigned to this batch.</p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(videoCollections).map(([collection, items]) => {
                      const expanded = openCollections[collection] ?? true;
                      return (
                        <div key={collection} className="rounded-lg border border-border/70 bg-background/60">
                          <div className="flex items-center gap-2 px-3 py-2">
                            <button
                              onClick={() => toggleCollection(collection)}
                              className="flex flex-1 items-center justify-between gap-2 text-left"
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <FolderOpen className="h-4 w-4 text-purple-500 shrink-0" />
                                <span className="text-sm font-medium text-foreground truncate">{collection}</span>
                              </span>
                              <span className="inline-flex items-center gap-2 shrink-0">
                                <span className="text-[10px] text-muted-foreground">{items.length}</span>
                                {expanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                              </span>
                            </button>
                            <button
                              onClick={() => removeCollectionFromBatch(collection, items)}
                              disabled={removingCollection === collection}
                              className="inline-flex items-center justify-center rounded-md border border-destructive/30 px-2 py-2 text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                              title="Remove collection from batch"
                            >
                              {removingCollection === collection ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                            </button>
                          </div>

                          {expanded && (
                            <div className="px-3 pb-3 space-y-1.5">
                              {items.map(video => (
                                <div
                                  key={video.id}
                                  className="flex flex-col gap-3 rounded-lg border border-border/60 bg-card px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <span className="min-w-0 text-sm text-foreground sm:truncate">{video.title}</span>
                                  <div className="grid w-full grid-cols-2 gap-2 shrink-0 sm:flex sm:w-auto sm:items-center">
                                    <button
                                      onClick={() => openViewsModal(video)}
                                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                      Views
                                    </button>
                                    <button
                                      onClick={() => setPlayingVideo(video)}
                                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                      Open
                                    </button>
                                    <button
                                      onClick={() => removeVideoFromBatch(video)}
                                      disabled={removingVideoId === video.id}
                                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-destructive/30 px-2.5 py-2 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
                                    >
                                      {removingVideoId === video.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                                      Remove
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-amber-500" />
                  <h3 className="text-sm font-semibold text-foreground">Materials by Folder</h3>
                </div>

                {(folders.length === 0 && materials.length === 0) ? (
                  <p className="text-xs text-muted-foreground">No materials assigned to this batch.</p>
                ) : (
                  <div className="rounded-lg border border-border/70 bg-background/40 p-3">
                    {renderFolderTree(null)}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>

      <VideoViewsModal
        video={selectedViewsVideo}
        data={videoViews}
        loading={loadingVideoViews}
        activeTab={activeViewsTab}
        onTabChange={setActiveViewsTab}
        onClose={() => {
          setSelectedViewsVideo(null);
          setVideoViews(null);
          setLoadingVideoViews(false);
        }}
      />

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

      {toast && (
        <div className="fixed bottom-6 right-6 z-[120] rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-elevated">
          {toast}
        </div>
      )}
    </div>
  );
}
