import { useState } from 'react';
import { FileText, Download, Presentation, StickyNote, Trash2, Loader2, AlertTriangle, Video, Play, X } from 'lucide-react';
import type { Material } from '@/types';
import { cn } from '@/lib/utils';

const fileIcons = {
  pdf:    FileText,
  slides: Presentation,
  notes:  StickyNote,
  video:  Video,
};

const fileColors = {
  pdf:    'text-live bg-live/10',
  slides: 'text-warning bg-warning/10',
  notes:  'text-primary bg-primary/10',
  video:  'text-purple-500 bg-purple-500/10',
};

interface FileCardProps {
  material:  Material;
  onDelete?: (id: string) => Promise<void>;
}

function DeleteConfirm({ onConfirm, onCancel, deleting }: { onConfirm: () => void; onCancel: () => void; deleting: boolean }) {
  return (
    <div className="mt-3 pt-3 border-t border-border/50 flex items-center gap-2 animate-fade-in">
      <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" />
      <p className="text-xs text-destructive flex-1">Delete this file?</p>
      <button onClick={onCancel} className="px-2.5 py-1 rounded-md text-xs font-medium bg-muted hover:bg-muted/80 transition-colors">Cancel</button>
      <button onClick={onConfirm} disabled={deleting}
        className="px-2.5 py-1 rounded-md text-xs font-semibold bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors disabled:opacity-60 flex items-center gap-1">
        {deleting ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
        {deleting ? 'Deleting…' : 'Delete'}
      </button>
    </div>
  );
}

/* Video player overlay */
function VideoModal({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-full max-w-3xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-white font-semibold text-sm truncate pr-4">{title}</h3>
          <button onClick={onClose} className="text-white/70 hover:text-white transition-colors shrink-0">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="relative w-full" style={{ paddingTop: '56.25%' }}>
          <iframe
            src={url}
            className="absolute inset-0 w-full h-full rounded-xl"
            allowFullScreen
            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
          />
        </div>
      </div>
    </div>
  );
}

export function FileCard({ material, onDelete }: FileCardProps) {
  const isVideo  = material.mediaType === 'video' || material.fileType === 'video';
  const Icon     = fileIcons[material.fileType] ?? FileText;
  const colorCls = fileColors[material.fileType] ?? fileColors.notes;

  const [confirming, setConfirming] = useState(false);
  const [deleting,   setDeleting]   = useState(false);
  const [showVideo,  setShowVideo]  = useState(false);

  const downloadUrl = material.signedUrl || material.fileUrl;

  const handleDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try { await onDelete(material.id); }
    finally { setDeleting(false); setConfirming(false); }
  };

  return (
    <>
      <div className={cn('bg-card rounded-xl p-4 shadow-card border transition-all',
        confirming ? 'border-destructive/40 ring-1 ring-destructive/20' : 'border-border/50 hover:shadow-card-hover')}>

        {/* Thumbnail for videos */}
        {isVideo && material.thumbnailUrl && (
          <div className="relative mb-3 rounded-lg overflow-hidden cursor-pointer group" onClick={() => setShowVideo(true)}>
            <img src={material.thumbnailUrl} alt={material.title} className="w-full h-32 object-cover" />
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center group-hover:bg-black/50 transition-colors">
              <div className="h-10 w-10 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <Play className="h-5 w-5 text-white fill-white ml-0.5" />
              </div>
            </div>
          </div>
        )}

        <div className="flex items-start gap-3">
          <div className={`p-2.5 rounded-lg shrink-0 ${colorCls}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="font-semibold text-sm text-foreground truncate">{material.title}</h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              {material.fileSize}
              {material.uploadedAt ? ` • ${new Date(material.uploadedAt).toLocaleDateString()}` : ''}
            </p>
            <span className={cn('inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium uppercase tracking-wide',
              isVideo ? 'bg-purple-500/10 text-purple-600' : 'bg-muted text-muted-foreground')}>
              {isVideo && <Video className="h-2.5 w-2.5" />}
              {material.fileType}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isVideo ? (
              <button onClick={() => setShowVideo(true)} title="Play video"
                className="p-2 rounded-lg hover:bg-purple-500/10 transition-colors text-purple-500">
                <Play className="h-4 w-4" />
              </button>
            ) : downloadUrl ? (
              <a href={downloadUrl} target="_blank" rel="noopener noreferrer" download title="Download file"
                className="p-2 rounded-lg hover:bg-muted transition-colors text-primary">
                <Download className="h-4 w-4" />
              </a>
            ) : (
              <button disabled className="p-2 rounded-lg text-muted-foreground opacity-40 cursor-not-allowed">
                <Download className="h-4 w-4" />
              </button>
            )}

            {onDelete && !confirming && (
              <button onClick={() => setConfirming(true)} title="Delete file"
                className="p-2 rounded-lg hover:bg-destructive/10 transition-colors text-muted-foreground hover:text-destructive">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {confirming && (
          <DeleteConfirm onConfirm={handleDelete} onCancel={() => setConfirming(false)} deleting={deleting} />
        )}
      </div>

      {showVideo && material.videoUrl && (
        <VideoModal url={material.videoUrl} title={material.title} onClose={() => setShowVideo(false)} />
      )}
    </>
  );
}
