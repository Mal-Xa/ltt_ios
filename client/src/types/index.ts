export type UserRole = 'super_admin' | 'admin' | 'coach' | 'student' | 'accountant';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
  phone?: string;
  batchId?: string;       // first batchId (convenience alias, students only)
  batchIds?: string[];    // all assigned batch IDs (students only)
  courseId?: string;      // assigned course (students only)
  student_id?: string;    // unique student identifier (students only)
  fatherName?: string;    // students only
  dob?: string;           // students only
  gender?: 'male' | 'female'; // students only
  admissionStatus?: 'approved'; // students only, set when admin approves
}

export interface Batch {
  id: string;
  name: string;
  coachId?: string | null;
  coachName?: string;
  studentIds?: string[];
  startDate?: string;
  year?: number;
  courseId?: string | null;
  subjectId?: string | null;
  whatsappGroupLink?: string | null;
}

export interface Subject {
  id: string;
  name: string;
  description: string;
  chapters: Chapter[];
  progress?: number;
  totalChapters: number;
  completedChapters: number;
  icon: string;
}

export interface Chapter {
  id: string;
  subjectId: string;
  title: string;
  order: number;
  items: LearningItem[];
  completed: boolean;
}

export interface LearningItem {
  id: string;
  type: 'lecture' | 'notes' | 'quiz' | 'live_class';
  title: string;
  completed: boolean;
  duration?: string;
  url?: string;
}

export interface LiveClass {
  id: string;
  title: string;
  subject: string;
  subjectId: string;
  chapter?: string;
  coachName: string;
  coachAvatar?: string;
  startTime: string;
  endTime: string;
  meetLink: string;
  isLive: boolean;
  batchId: string;
  status?: 'scheduled' | 'live' | 'completed';
}

export interface Lecture {
  id: string;
  title: string;
  subject: string;
  chapter?: string;
  duration: string;
  thumbnailUrl?: string;
  videoUrl: string;
  coachName: string;
  uploadedAt: string;
  watched?: boolean;
}

export interface MaterialFolder {
  id: string;
  name: string;
  subjectId: string;
  batchId: string;
  parentFolderId: string | null;
  createdBy: string;
  createdAt: string;
}

export interface Material {
  id: string;
  title: string;
  subject?: string;
  subjectId: string;
  batchId: string;
  folderId?: string | null;
  mediaType: 'video' | 'notes';
  fileType: 'pdf' | 'slides' | 'notes' | 'video';
  fileUrl?: string | null;
  signedUrl?: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  bunnyId?: string | null;
  fileSize: string;
  uploadedAt: string;
  uploadedBy?: string;
  isLink?: boolean;
  sourceMaterialId?: string;
}

export interface Quiz {
  id: string;
  title: string;
  subject: string;
  batchId?: string;
  batchIds?: string[];
  chapter?: string;
  questions: QuizQuestion[];
  totalQuestions: number;
  duration: string;
  durationMinutes?: number;
  retakeable?: boolean;
  completed?: boolean;
  score?: number;
}

export interface QuizQuestion {
  id: string;
  type?: 'multiple_choice' | 'short_answer';
  question: string;
  imageUrl?: string;
  options?: string[];
  correctAnswer?: number;
  correctTextAnswer?: string;
}

export interface QuizResultSummary {
  id: string;
  studentId: string;
  studentName: string;
  studentRollId: string;
  batchNames?: string[];
  score: number;
  correct: number;
  total: number;
  submittedAt: string;
  attemptNumber: number;
}

export interface AttendanceRecord {
  id: string;
  date: string;
  classTitle: string;
  subject: string;
  status: 'present' | 'absent';
  joinTime?: string;
}

export interface Notice {
  id: string;
  title: string;
  content: string;
  date: string;
  priority: 'high' | 'medium' | 'low';
  author: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  type: 'class' | 'material' | 'quiz' | 'notice';
}

export interface Payment {
  id: string;
  studentId: string;
  studentName: string;
  amount: number;
  status: 'paid' | 'pending' | 'overdue' | 'refunded';
  date: string;
  batchName: string;
}

export interface ActivityItem {
  id: string;
  message: string;
  time: string;
  type: 'lecture' | 'material' | 'quiz' | 'class' | 'attendance';
  icon: string;
}
// ── FTP virtual filesystem types ──────────────────────────────────────────────
export interface FtpFolder {
  type: 'folder';
  name: string;
  key: string;
  path: string;
}

export interface FtpFile {
  type: 'file';
  name: string;
  key: string;
  path: string;
  size: number;
  sizeFormatted: string;
  lastModified: string;
  ext: string;
  mediaType: 'video' | 'document';
  url: string;
}

// ── Video (Bunny-backed) types ─────────────────────────────────────────────────
export interface Video {
  id: string;
  title: string;
  subjectId: string;
  batchId: string;
  bunnyId: string;
  playbackUrl: string;
  thumbnailUrl: string;
  fileSize: number;
  uploadedBy: string;
  uploadedAt: string;
  coachId?: string;
}

export interface FtpBreadcrumb {
  name: string;
  path: string;
}

export interface FtpDirectory {
  path: string;
  breadcrumb: FtpBreadcrumb[];
  folders: FtpFolder[];
  files: FtpFile[];
}
// ── Bunny video library types (live Bunny Stream API) ────────────────────────
export interface VideoFolder {
  id: string;             // Bunny collection guid
  name: string;
  videoCount: number;     // from Bunny
  totalSize: number;      // bytes, from Bunny
  previewImageUrls: string[]; // thumbnail URLs Bunny picks automatically
  parentId: string | null;
  coachId?: string;
  createdAt?: string;
}

export interface VideoFile {
  id: string;             // Bunny video guid
  bunnyId: string;        // same as id
  title: string;
  videoUrl: string;       // iframe embed URL
  thumbnailUrl: string;
  folderId: string | null; // collectionId
  views: number;          // live from Bunny
  length: number;         // duration in seconds
  fileSize: number;       // storageSize in bytes
  status: number;         // 4 = ready, lower = encoding
  encodeProgress: number; // 0–100
  uploadedAt: string;
  coachId?: string;
}

export interface VideoListResponse {
  folders: VideoFolder[];
  videos: VideoFile[];
  breadcrumb: { key: string; name: string }[];
  currentFolder: string | null;
}

export interface CourseVideo {
  id: string;
  videoId: string;
  title: string;
  bunnyId: string;
  playbackUrl: string;
  thumbnailUrl: string;
  batchId: string;
  subjectName?: string;
  virtualCollectionName?: string;
  assignedAt: string;
  assignedBy?: string;
}

export interface VideoViewStudent {
  id: string;
  name: string;
  email?: string;
  avatar?: string;
  student_id?: string;
  viewedAt?: string | null;
}

export interface VideoAssignmentViews {
  assignmentId: string;
  batch: {
    id: string;
    name: string;
  };
  classroomCount: number;
  totalViews: number;
  viewedStudents: VideoViewStudent[];
  notViewedStudents: VideoViewStudent[];
}
// ── Preset types ─────────────────────────────────────────────────────────────
export interface PresetMaterial {
  id: string;
  presetId: string;
  fileKey: string;
  fileUrl: string;
  title: string;
  folderId: string | null;
  orderIndex: number;
}

export interface Preset {
  id: string;
  name: string;
  createdBy: string;
  creatorRole: string;
  createdAt: string;
  folders?: PresetFolder[];
  videos?: PresetVideo[];
  materials?: PresetMaterial[];
}

export interface PresetFolder {
  id: string;
  presetId: string;
  name: string;
  orderIndex: number;
}

export interface PresetVideo {
  id: string;
  presetId: string;
  folderId: string | null;
  videoId: string;
  videoTitle: string;
  thumbnailUrl: string;
  videoUrl: string;
  orderIndex: number;
}
