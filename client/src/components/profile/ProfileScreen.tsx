import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  LogOut,
  Pencil,
  RotateCcw,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { api } from '@/services/api';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { useBackNavigationHandler } from '@/hooks/backNavigation';

type ProfileDetail = {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
};

type ProfileScreenProps = {
  roleLabel: string;
  roleDescription?: string;
  details: ProfileDetail[];
};

const MAX_AVATAR_FILE_SIZE = 2 * 1024 * 1024;
const CROP_SIZE = 280;

function normalizeIndianPhoneNumber(phone: string) {
  const trimmed = phone.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) return trimmed;

  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return trimmed;
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load image.'));
    image.src = src;
  });
}

async function cropImageToSquare(src: string, offsetX: number, offsetY: number, scale: number) {
  const image = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = CROP_SIZE;
  canvas.height = CROP_SIZE;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Image editor is not available right now.');
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, CROP_SIZE, CROP_SIZE);

  const fittedScale = Math.max(CROP_SIZE / image.naturalWidth, CROP_SIZE / image.naturalHeight);
  const drawScale = fittedScale * scale;
  const drawWidth = image.naturalWidth * drawScale;
  const drawHeight = image.naturalHeight * drawScale;

  context.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  return canvas.toDataURL('image/jpeg', 0.92);
}

export function ProfileScreen({ roleLabel, roleDescription, details }: ProfileScreenProps) {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cropImageRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [cropSource, setCropSource] = useState('');
  const [cropScale, setCropScale] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [cropBounds, setCropBounds] = useState({ minX: 0, maxX: 0, minY: 0, maxY: 0 });
  const [cropImageSize, setCropImageSize] = useState({ width: CROP_SIZE, height: CROP_SIZE });
  const [processingCrop, setProcessingCrop] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (!editing) return;
    setEditName(user?.name ?? '');
    setEditEmail(user?.email ?? '');
    setEditPhone(user?.phone ?? '');
    setEditAvatar(user?.avatar ?? '');
  }, [editing, user]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    setDeleteError('');

    try {
      await api.deleteAccount();
      await logout();
      navigate('/login', {
        replace: true,
        state: { successMessage: 'Your account has been deleted successfully.' },
      });
    } catch (err) {
      setDeleteError((err as Error).message ?? 'Failed to delete account.');
      setDeletingAccount(false);
      setDeleteDialogOpen(false);
    }
  };

  const openEdit = () => {
    setError('');
    setEditing(true);
  };

  const closeEdit = () => {
    setEditing(false);
    setError('');
  };

  useBackNavigationHandler(() => {
    if (cropDialogOpen) {
      handleCloseCropDialog(false);
      return true;
    }

    if (editing) {
      closeEdit();
      return true;
    }

    return false;
  });

  const clampOffset = (nextX: number, nextY: number) => ({
    x: Math.min(cropBounds.maxX, Math.max(cropBounds.minX, nextX)),
    y: Math.min(cropBounds.maxY, Math.max(cropBounds.minY, nextY)),
  });

  const resetCropState = (src: string, width: number, height: number) => {
    const fittedScale = Math.max(CROP_SIZE / width, CROP_SIZE / height);
    const fittedWidth = width * fittedScale;
    const fittedHeight = height * fittedScale;

    setCropSource(src);
    setCropScale(1);
    setCropImageSize({ width, height });
    setCropOffset({
      x: (CROP_SIZE - fittedWidth) / 2,
      y: (CROP_SIZE - fittedHeight) / 2,
    });
    setCropDialogOpen(true);
  };

  useEffect(() => {
    if (!cropSource) return;

    const fittedScale = Math.max(CROP_SIZE / cropImageSize.width, CROP_SIZE / cropImageSize.height);
    const fittedWidth = cropImageSize.width * fittedScale * cropScale;
    const fittedHeight = cropImageSize.height * fittedScale * cropScale;
    const nextBounds = {
      minX: Math.min(0, CROP_SIZE - fittedWidth),
      maxX: Math.max(0, CROP_SIZE - fittedWidth),
      minY: Math.min(0, CROP_SIZE - fittedHeight),
      maxY: Math.max(0, CROP_SIZE - fittedHeight),
    };

    setCropBounds(nextBounds);
    setCropOffset(current => ({
      x: Math.min(nextBounds.maxX, Math.max(nextBounds.minX, current.x)),
      y: Math.min(nextBounds.maxY, Math.max(nextBounds.minY, current.y)),
    }));
  }, [cropImageSize.height, cropImageSize.width, cropScale, cropSource]);

  const handleAvatarSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      event.target.value = '';
      return;
    }

    if (file.size > MAX_AVATAR_FILE_SIZE) {
      setError('Profile photo must be 2MB or smaller.');
      event.target.value = '';
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const image = await loadImage(dataUrl);
      resetCropState(dataUrl, image.naturalWidth, image.naturalHeight);
      setError('');
    } catch (err) {
      setError((err as Error).message ?? 'Failed to load image.');
    } finally {
      event.target.value = '';
    }
  };

  const handleCropPointerDown = (event: ReactPointerEvent<HTMLImageElement>) => {
    if (!cropDialogOpen) return;

    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: cropOffset.x,
      originY: cropOffset.y,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleCropPointerMove = (event: ReactPointerEvent<HTMLImageElement>) => {
    const dragState = dragStateRef.current;
    if (!dragState || dragState.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - dragState.startX;
    const deltaY = event.clientY - dragState.startY;
    setCropOffset(clampOffset(dragState.originX + deltaX, dragState.originY + deltaY));
  };

  const handleCropPointerUp = (event: ReactPointerEvent<HTMLImageElement>) => {
    if (dragStateRef.current?.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handleApplyCrop = async () => {
    if (!cropSource) return;

    setProcessingCrop(true);
    try {
      const croppedAvatar = await cropImageToSquare(cropSource, cropOffset.x, cropOffset.y, cropScale);
      setEditAvatar(croppedAvatar);
      setCropDialogOpen(false);
      setCropSource('');
      setError('');
    } catch (err) {
      setError((err as Error).message ?? 'Failed to crop image.');
    } finally {
      setProcessingCrop(false);
    }
  };

  const handleCloseCropDialog = (open: boolean) => {
    setCropDialogOpen(open);
    if (!open) {
      dragStateRef.current = null;
      setCropSource('');
      setProcessingCrop(false);
    }
  };

  const handleSave = async () => {
    if (!editName.trim()) {
      setError('Name is required.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const updated = await api.updateProfile({
        name: editName.trim(),
        email: editEmail.trim() || undefined,
        phone: normalizeIndianPhoneNumber(editPhone),
        avatar: editAvatar || '',
      });

      useAuthStore.setState(state => ({
        user: state.user ? { ...state.user, ...updated } : state.user,
      }));
      setEditing(false);
    } catch (err) {
      setError((err as Error).message ?? 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-in">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground md:text-2xl">Profile</h1>
          <p className="text-sm text-muted-foreground">Manage your public info and account details.</p>
        </div>
        {!editing && (
          <button
            onClick={openEdit}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-sm font-semibold text-foreground shadow-card transition hover:bg-muted"
          >
            <Pencil className="h-4 w-4" />
            Edit profile
          </button>
        )}
      </div>

      <section className="overflow-hidden rounded-[28px] border border-border/60 bg-card shadow-card">
        <div className="h-28 bg-[radial-gradient(circle_at_top_left,_hsl(var(--primary)/0.24),_transparent_45%),linear-gradient(135deg,hsl(var(--primary)/0.18),hsl(var(--accent)/0.16))] md:h-36" />
        <div className="px-5 pb-5 md:px-8 md:pb-8">
          <div className="flex flex-col gap-5 md:-mt-12 md:flex-row md:items-end md:justify-between">
            <div className="-mt-12 flex flex-col gap-4 md:-mt-16 md:flex-row md:items-end">
              <div className="relative">
                <ProfileAvatar
                  src={editing ? editAvatar || undefined : user?.avatar || undefined}
                  name={editing ? editName : user?.name}
                  className="h-24 w-24 border-4 border-card bg-muted md:h-32 md:w-32"
                  fallbackClassName="text-2xl md:text-3xl"
                />
                {editing && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-1 right-1 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/50 bg-foreground text-background shadow-card transition hover:scale-105"
                    aria-label="Change profile photo"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarSelect}
                />
              </div>

              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-foreground md:text-3xl">
                  {editing ? editName || 'Your name' : user?.name}
                </h2>
                <p className="text-sm font-medium text-muted-foreground">{roleLabel}</p>
                {roleDescription && <p className="max-w-xl text-sm text-muted-foreground">{roleDescription}</p>}
              </div>
            </div>

            {editing ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"
                >
                  <ImagePlus className="h-4 w-4" />
                  {editAvatar ? 'Change photo' : 'Add photo'}
                </button>
                {editAvatar && (
                  <button
                    type="button"
                    onClick={() => setEditAvatar('')}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" />
                    Remove
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 self-start rounded-full border border-border bg-background px-4 py-2 text-sm text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-success" />
                Profile visible on this device
              </div>
            )}
          </div>
        </div>
      </section>

      {editing ? (
        <section className="rounded-[28px] border border-border/60 bg-card p-5 shadow-card md:p-7">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-foreground">Edit profile</h3>
              <p className="text-sm text-muted-foreground">Preview changes before saving, similar to a social profile edit flow.</p>
            </div>
          </div>

          {error && (
            <p className="mb-4 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Name</label>
              <input
                value={editName}
                onChange={event => setEditName(event.target.value)}
                autoFocus
                className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary/25"
                placeholder="Your name"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Phone</label>
              <input
                value={editPhone}
                onChange={event => setEditPhone(event.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary/25"
                placeholder="9876543210"
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Email</label>
              <input
                type="email"
                value={editEmail}
                onChange={event => setEditEmail(event.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary/25"
                placeholder="you@example.com"
              />
            </div>
          </div>

          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={closeEdit}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              <X className="h-4 w-4" />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-full gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </section>
      ) : (
        <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-[28px] border border-border/60 bg-card shadow-card">
            <div className="border-b border-border/60 px-5 py-4 md:px-6">
              <h3 className="text-base font-semibold text-foreground">Account details</h3>
            </div>
            <div className="divide-y divide-border/60">
              {details.map(detail => (
                <div key={detail.label} className="flex items-start gap-3 px-5 py-4 md:px-6">
                  <div className="mt-0.5 rounded-2xl bg-primary/10 p-2 text-primary">
                    <detail.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{detail.label}</p>
                    <div className="mt-1 text-sm text-foreground">{detail.value}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[28px] border border-border/60 bg-card p-5 shadow-card md:p-6">
            <h3 className="text-base font-semibold text-foreground">Quick actions</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              Keep your profile photo and contact info updated so the app stays consistent across desktop and mobile views.
            </p>
            <div className="mt-5 flex flex-col gap-3">
              <button
                type="button"
                onClick={openEdit}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                <Pencil className="h-4 w-4" />
                Edit profile
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-live/10 px-4 py-3 text-sm font-semibold text-live transition hover:bg-live/20"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        </section>
      )}

      {editing && (
        <button
          type="button"
          onClick={handleLogout}
          className="w-full rounded-[24px] bg-live/10 px-4 py-3 text-sm font-semibold text-live transition hover:bg-live/20"
        >
          Sign out
        </button>
      )}

      {!editing && (
        <section className="rounded-[28px] border border-live/30 bg-card p-5 shadow-card md:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-live/10 text-live">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-foreground">Delete Account</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Deleting your account is permanent and cannot be undone.
                </p>
                {deleteError && (
                  <p className="mt-3 rounded-2xl bg-destructive/10 px-4 py-3 text-sm text-destructive">{deleteError}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDeleteDialogOpen(true)}
              disabled={deletingAccount}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-live px-4 py-3 text-sm font-semibold text-white transition hover:bg-live/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {deletingAccount ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete Account
            </button>
          </div>
        </section>
      )}

      <Dialog open={cropDialogOpen} onOpenChange={handleCloseCropDialog}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] rounded-[28px] border-border/60 p-0 sm:max-w-xl">
          <div className="overflow-hidden rounded-[28px] bg-card">
            <DialogHeader className="px-5 pb-3 pt-5 text-left md:px-6 md:pt-6">
              <DialogTitle>Crop profile photo</DialogTitle>
              <DialogDescription>
                Drag the image and zoom in until the profile picture looks right.
              </DialogDescription>
            </DialogHeader>

            <div className="px-5 pb-5 md:px-6 md:pb-6">
              <div className="mx-auto flex max-w-sm flex-col gap-5">
                <div className="rounded-[32px] bg-black p-4">
                  <div className="relative mx-auto h-[280px] w-[280px] overflow-hidden rounded-[36px] bg-black">
                    <img
                      ref={cropImageRef}
                      src={cropSource}
                      alt="Crop preview"
                      className="absolute left-0 top-0 max-w-none touch-none select-none"
                      style={{
                        width: `${cropImageSize.width * Math.max(CROP_SIZE / cropImageSize.width, CROP_SIZE / cropImageSize.height) * cropScale}px`,
                        height: `${cropImageSize.height * Math.max(CROP_SIZE / cropImageSize.width, CROP_SIZE / cropImageSize.height) * cropScale}px`,
                        transform: `translate3d(${cropOffset.x}px, ${cropOffset.y}px, 0)`,
                        cursor: 'grab',
                      }}
                      onPointerDown={handleCropPointerDown}
                      onPointerMove={handleCropPointerMove}
                      onPointerUp={handleCropPointerUp}
                      onPointerCancel={handleCropPointerUp}
                      draggable={false}
                    />
                    <div className="pointer-events-none absolute inset-0 rounded-[36px] shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]" />
                    <div className="pointer-events-none absolute inset-0 rounded-[36px] border border-white/70" />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    <span>Zoom</span>
                    <button
                      type="button"
                      onClick={() => setCropScale(1)}
                      className="inline-flex items-center gap-1 text-[11px] text-foreground transition hover:text-primary"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="3"
                    step="0.01"
                    value={cropScale}
                    onChange={event => setCropScale(Number(event.target.value))}
                    className="w-full accent-primary"
                  />
                </div>

                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => handleCloseCropDialog(false)}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-background px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCrop}
                    disabled={processingCrop}
                    className="inline-flex items-center justify-center gap-2 rounded-full gradient-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {processingCrop ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    {processingCrop ? 'Applying...' : 'Apply crop'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Account</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete your account and all associated data?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingAccount}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void handleDeleteAccount();
              }}
              disabled={deletingAccount}
              className="bg-live text-white hover:bg-live/90"
            >
              {deletingAccount ? 'Deleting...' : 'Delete Account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
