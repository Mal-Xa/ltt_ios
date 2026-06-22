import { useEffect, useMemo, useState } from 'react';
import { BellRing, ChevronRight, Loader2, MessageCircle, Video } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import type { Batch, CourseVideo, Material, Notice } from '@/types';
import { cn } from '@/lib/utils';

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

function isSpecialBatch(batch: Batch) {
  return getSpecialBatchType(batch) !== null;
}

function sortStudentBatches(items: Batch[]) {
  return [...items].sort((a, b) => {
    const aSpecial = isSpecialBatch(a);
    const bSpecial = isSpecialBatch(b);
    if (aSpecial !== bSpecial) return aSpecial ? 1 : -1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

function parseTime(value?: string | null) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

export default function StudentDashboard() {
  const navigate = useNavigate();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [videos, setVideos] = useState<CourseVideo[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    (async () => {
      setLoading(true);
      try {
        const applyCourseVideos = (data: unknown) => {
          if (!active) return;
          setVideos((data as CourseVideo[]) || []);
        };

        const [noticeData, batchData, videoData, materialData] = await Promise.all([
          api.getNotices() as Promise<Notice[]>,
          api.getBatches() as Promise<Batch[]>,
          api.getCourseVideosCached(applyCourseVideos) as Promise<CourseVideo[]>,
          api.getMaterials() as Promise<Material[]>,
        ]);

        if (!active) return;
        setNotices(noticeData || []);
        setBatches(sortStudentBatches(batchData || []));
        applyCourseVideos(videoData || []);
        setMaterials((materialData || []).filter((item) => item.mediaType !== 'video' && item.fileType !== 'video'));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const latestNotice = useMemo(() => {
    return [...notices]
      .sort((a, b) => {
        const timeDiff = parseTime(b.date) - parseTime(a.date);
        return timeDiff || b.id.localeCompare(a.id);
      })
      .slice(0, 3);
  }, [notices]);

  const videosByBatch = useMemo(() => {
    const grouped = new Map<string, CourseVideo[]>();

    videos.forEach((video) => {
      if (!grouped.has(video.batchId)) grouped.set(video.batchId, []);
      grouped.get(video.batchId)?.push(video);
    });

    grouped.forEach((items) => {
      items.sort((a, b) => {
        const timeDiff = parseTime(b.assignedAt) - parseTime(a.assignedAt);
        return timeDiff || a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
      });
    });

    return grouped;
  }, [videos]);

  const whatsappBatches = useMemo(
    () => batches.filter((batch) => Boolean(batch.whatsappGroupLink)),
    [batches],
  );

  const materialsByBatch = useMemo(() => {
    const grouped = new Map<string, Material[]>();
    materials.forEach((material) => {
      if (!material.batchId) return;
      if (!grouped.has(material.batchId)) grouped.set(material.batchId, []);
      grouped.get(material.batchId)?.push(material);
    });
    return grouped;
  }, [materials]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-foreground md:text-2xl">Dashboard</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Your batches and learning videos</p>
      </div>

      <section className="rounded-[28px] border border-border/70 bg-card p-5 shadow-card">
        <div className="mb-4 flex items-center gap-2 text-foreground">
          <BellRing className="h-4 w-4 text-red-500" />
          <h2 className="text-lg font-bold">Latest Notices</h2>
        </div>

        {latestNotice.length > 0 ? (
          <div className="space-y-3">
            {latestNotice.map((notice, index) => (
              <div key={notice.id} className="rounded-[24px] border border-border/60 bg-muted/20 p-4">
                <div
                  className={cn(
                    'mx-auto w-fit max-w-full rounded-[22px] px-5 py-3 text-center shadow-lg',
                    index === 0
                      ? 'bg-teal-700 text-cyan-300'
                      : index === 1
                        ? 'bg-[#6c2d2f] text-rose-300'
                        : 'bg-[#6c680f] text-yellow-300',
                  )}
                >
                  <p className="truncate text-xl font-medium tracking-[0.02em] sm:text-3xl">{notice.title}</p>
                </div>
                {notice.content && (
                  <p className="mt-3 text-sm text-muted-foreground">{notice.content}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-[24px] border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
            No notices yet.
          </div>
        )}
      </section>

      {/* <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-[24px] border border-border/70 bg-card px-5 py-4 shadow-card">
          <p className="text-sm text-muted-foreground">Total Batches</p>
          <p className="mt-2 text-3xl font-bold text-foreground">{batches.length}</p>
        </div>
        <div className="rounded-[24px] border border-border/70 bg-card px-5 py-4 shadow-card">
          <p className="text-sm text-muted-foreground">Total Videos</p>
          <p className="mt-2 text-3xl font-bold text-foreground">{videos.length}</p>
        </div>
      </section>
        */}
      <section className="space-y-5">
        {batches.length === 0 ? (
          <div className="rounded-[28px] border border-dashed border-border bg-card px-5 py-10 text-center shadow-card">
            <Video className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 text-sm font-semibold text-foreground">No batches assigned</p>
            <p className="mt-1 text-xs text-muted-foreground">Your batches will appear here once they are assigned.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {batches.map((batch, index) => {
                const batchVideos = videosByBatch.get(batch.id) || [];
                const batchMaterials = materialsByBatch.get(batch.id) || [];
                const uniqueBatchVideos = batchVideos.filter((video, i, arr) => {
                  const key = video.videoId || video.bunnyId || video.id;
                  return arr.findIndex((v) => (v.videoId || v.bunnyId || v.id) === key) === i;
                });
                const uniqueBatchMaterials = batchMaterials.filter((material, i, arr) => {
                  const key = material.sourceMaterialId || material.fileUrl || material.signedUrl || material.title;
                  return arr.findIndex((m) => (
                    m.sourceMaterialId || m.fileUrl || m.signedUrl || m.title
                  ) === key) === i;
                });

                return (
                  <button
                    key={batch.id}
                    type="button"
                    onClick={() => navigate(`/student-batches/${batch.id}`)}
                    className={cn(
                      'flex items-center gap-4 rounded-[24px] border bg-card px-4 py-4 text-left shadow-card transition-all',
                      'border-border/70 hover:border-primary/30',
                    )}
                  >
                    <div className={cn(
                      'flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-bold',
                      'bg-muted text-foreground',
                    )}>
                      {getSpecialBatchType(batch) === 'reasoning' ? 'R' : getSpecialBatchType(batch) === 'gk' ? 'GK' : 'FS'}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-lg font-semibold text-foreground">{batch.name}</p>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {uniqueBatchVideos.length} video{uniqueBatchVideos.length === 1 ? '' : 's'} · {uniqueBatchMaterials.length} material{uniqueBatchMaterials.length === 1 ? '' : 's'}
                      </p>
                    </div>

                    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section className="rounded-[28px] border border-border/70 bg-card p-5 shadow-card">
        <div className="mb-4 flex items-center gap-2 text-foreground">
          <MessageCircle className="h-4 w-4 text-emerald-600" />
          <h2 className="text-lg font-bold">WhatsApp</h2>
        </div>

        {whatsappBatches.length > 0 ? (
          <div className="space-y-3">
            {whatsappBatches.map((batch) => (
              <div
                key={batch.id}
                className="flex flex-col gap-4 rounded-[22px] border border-border/70 bg-background px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-foreground">Batch WhatsApp Group</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Stay updated with your batch announcements in {batch.name}.
                  </p>
                </div>
                <a
                  href={batch.whatsappGroupLink || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-[16px] bg-green-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-green-700 sm:shrink-0"
                >
                  <MessageCircle className="h-4 w-4" />
                  Join Group
                </a>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-[24px] border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
            No WhatsApp group link available yet.
          </div>
        )}
      </section>

    </div>
  );
}
