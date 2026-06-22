import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import type { LiveClass } from '@/types';
import { X, Loader2, Video, Link2, Calendar, Clock, Users, AlertCircle } from 'lucide-react';

interface Batch { id: string; name: string; }

interface Props {
  editData?: LiveClass;
  onClose:  () => void;
  onSaved:  () => void;
}

export default function CreateLiveClass({ editData, onClose, onSaved }: Props) {
  const { user } = useAuthStore();
  const isEdit = !!editData;

  const [batches,  setBatches]  = useState<Batch[]>([]);
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState('');

  const [form, setForm] = useState({
    title:     editData?.title     ?? '',
    batchId:   editData?.batchId   ?? '',
    meetLink:  editData?.meetLink  ?? '',
    startTime: editData?.startTime ? toLocalInput(editData.startTime) : '',
    endTime:   editData?.endTime   ? toLocalInput(editData.endTime)   : '',
  });

  function toLocalInput(iso: string) {
    const d = new Date(iso);
    const off = d.getTimezoneOffset();
    const local = new Date(d.getTime() - off * 60000);
    return local.toISOString().slice(0, 16);
  }

  useEffect(() => {
    api.getBatches()
      .then(d => setBatches((d as Batch[]) ?? []))
      .catch(() => {});
  }, []);

  const set = (field: keyof typeof form, val: string) => {
    setForm(prev => ({ ...prev, [field]: val }));
  };

  const validate = () => {
    if (!form.title.trim())     return 'Title is required';
    if (!form.batchId)          return 'Please select a batch';
    if (!form.meetLink.trim())  return 'Google Meet link is required';
    if (!/^https?:\/\//.test(form.meetLink)) return 'Meet link must be a valid URL';
    if (!form.startTime)        return 'Start time is required';
    if (!form.endTime)          return 'End time is required';
    if (new Date(form.endTime) <= new Date(form.startTime)) return 'End time must be after start time';
    return null;
  };

  const handleSubmit = async () => {
    const err = validate();
    if (err) { setError(err); return; }
    setSaving(true);
    setError('');

    const payload = {
      title:     form.title,
      chapterId: '',
      batchId:   form.batchId,
      coachName: user?.name ?? '',
      meetLink:  form.meetLink,
      startTime: new Date(form.startTime).toISOString(),
      endTime:   new Date(form.endTime).toISOString(),
    };

    try {
      if (isEdit && editData) {
        await api.updateClass(editData.id, payload);
      } else {
        await api.createClass(payload);
      }
      onSaved();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to save';
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  // Lock scroll while open
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
      <div className="bg-card rounded-2xl w-full max-w-lg shadow-2xl border border-border/50 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl gradient-primary flex items-center justify-center">
              <Video className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h2 className="font-bold text-foreground text-base">
                {isEdit ? 'Edit Live Class' : 'Schedule Live Class'}
              </h2>
              <p className="text-xs text-muted-foreground">Via Google Meet</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl text-muted-foreground hover:bg-muted transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <div className="p-5 space-y-4 overflow-y-auto max-h-[70vh]">
          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">Class Title *</label>
            <input
              type="text"
              value={form.title}
              onChange={e => set('title', e.target.value)}
              placeholder="e.g. Introduction to Algebra"
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
            />
          </div>

          {/* Batch row */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              <Users className="inline h-3 w-3 mr-1" />Batch *
            </label>
            <select
              value={form.batchId}
              onChange={e => set('batchId', e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
            >
              <option value="">Select batch</option>
              {batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>

          {/* Google Meet Link */}
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              <Link2 className="inline h-3 w-3 mr-1" />Google Meet Link *
            </label>
            <input
              type="url"
              value={form.meetLink}
              onChange={e => set('meetLink', e.target.value)}
              placeholder="https://meet.google.com/abc-defg-hij"
              className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all font-mono"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Create a meeting at{' '}
              <a href="https://meet.google.com/new" target="_blank" rel="noreferrer" className="text-primary underline">
                meet.google.com
              </a>{' '}
              and paste the link here.
            </p>
          </div>

          {/* Start & End Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                <Calendar className="inline h-3 w-3 mr-1" />Start Time *
              </label>
              <input
                type="datetime-local"
                value={form.startTime}
                onChange={e => set('startTime', e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                <Clock className="inline h-3 w-3 mr-1" />End Time *
              </label>
              <input
                type="datetime-local"
                value={form.endTime}
                onChange={e => set('endTime', e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all"
              />
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-destructive/10 text-destructive text-sm">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-3 p-5 border-t border-border">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-border text-sm font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl gradient-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
            {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Schedule Class'}
          </button>
        </div>
      </div>
    </div>
  );
}
