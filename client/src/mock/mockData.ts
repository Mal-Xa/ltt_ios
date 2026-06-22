import type {
  User, Batch, Subject, LiveClass, Lecture, Material, Quiz,
  AttendanceRecord, Notice, Notification, Payment, ActivityItem, QuizQuestion
} from '@/types';

export const mockUsers: User[] = [
  { id: '1', name: 'Aarav Sharma', email: 'aarav@example.com', role: 'student', avatar: '', phone: '9876543210', batchId: 'b1' },
  { id: '2', name: 'Priya Patel', email: 'priya@example.com', role: 'coach', avatar: '', phone: '9876543211' },
  { id: '3', name: 'Admin User', email: 'admin@example.com', role: 'super_admin', avatar: '' },
  { id: '4', name: 'Ravi Kumar', email: 'ravi@example.com', role: 'accountant', avatar: '' },
  { id: '5', name: 'Sneha Gupta', email: 'sneha@example.com', role: 'student', avatar: '', batchId: 'b1' },
  { id: '6', name: 'Rahul Verma', email: 'rahul@example.com', role: 'student', avatar: '', batchId: 'b1' },
];

export const mockBatches: Batch[] = [
  { id: 'b1', name: 'DSA Batch 2026', coachId: '2', coachName: 'Priya Patel', studentIds: ['1', '5', '6'], startDate: '2026-01-15' },
  { id: 'b2', name: 'Web Dev Batch', coachId: '2', coachName: 'Priya Patel', studentIds: [], startDate: '2026-02-01' },
];

export const mockSubjects: Subject[] = [
  {
    id: 's1', name: 'Data Structures', description: 'Master fundamental data structures', icon: '🏗️',
    totalChapters: 5, completedChapters: 2, progress: 40,
    chapters: [
      {
        id: 'c1', subjectId: 's1', title: 'Introduction to Data Structures', order: 1, completed: true,
        items: [
          { id: 'li1', type: 'lecture', title: 'What is Data Structure?', completed: true, duration: '25 min' },
          { id: 'li2', type: 'notes', title: 'Basic Concepts', completed: true },
          { id: 'li3', type: 'quiz', title: 'Introduction Quiz', completed: true },
        ]
      },
      {
        id: 'c2', subjectId: 's1', title: 'Arrays & Strings', order: 2, completed: true,
        items: [
          { id: 'li4', type: 'lecture', title: 'Arrays Explained', completed: true, duration: '40 min' },
          { id: 'li5', type: 'quiz', title: 'Array Quiz', completed: true },
        ]
      },
      {
        id: 'c3', subjectId: 's1', title: 'Linked Lists', order: 3, completed: false,
        items: [
          { id: 'li6', type: 'lecture', title: 'Linked List Basics', completed: true, duration: '35 min' },
          { id: 'li7', type: 'live_class', title: 'Live: Doubly Linked List', completed: false },
          { id: 'li8', type: 'notes', title: 'Linked List Notes', completed: false },
          { id: 'li9', type: 'quiz', title: 'Linked List Quiz', completed: false },
        ]
      },
      {
        id: 'c4', subjectId: 's1', title: 'Stacks & Queues', order: 4, completed: false,
        items: [
          { id: 'li10', type: 'lecture', title: 'Stack Operations', completed: false, duration: '30 min' },
          { id: 'li11', type: 'quiz', title: 'Stack Quiz', completed: false },
        ]
      },
      {
        id: 'c5', subjectId: 's1', title: 'Trees', order: 5, completed: false,
        items: [
          { id: 'li12', type: 'lecture', title: 'Binary Trees', completed: false, duration: '45 min' },
          { id: 'li13', type: 'notes', title: 'Tree Traversals', completed: false },
        ]
      },
    ]
  },
  {
    id: 's2', name: 'Algorithms', description: 'Learn problem-solving techniques', icon: '⚡',
    totalChapters: 4, completedChapters: 1, progress: 25,
    chapters: [
      {
        id: 'c6', subjectId: 's2', title: 'Sorting Algorithms', order: 1, completed: true,
        items: [
          { id: 'li14', type: 'lecture', title: 'Bubble & Selection Sort', completed: true, duration: '30 min' },
          { id: 'li15', type: 'quiz', title: 'Sorting Quiz', completed: true },
        ]
      },
      {
        id: 'c7', subjectId: 's2', title: 'Searching Algorithms', order: 2, completed: false,
        items: [
          { id: 'li16', type: 'lecture', title: 'Binary Search', completed: false, duration: '25 min' },
        ]
      },
    ]
  },
  {
    id: 's3', name: 'Operating Systems', description: 'Understand OS concepts', icon: '🖥️',
    totalChapters: 6, completedChapters: 0, progress: 0,
    chapters: []
  },
  {
    id: 's4', name: 'Database Systems', description: 'SQL, NoSQL and database design', icon: '🗄️',
    totalChapters: 5, completedChapters: 0, progress: 0,
    chapters: []
  },
];

export const mockLiveClasses: LiveClass[] = [
  {
    id: 'lc1', title: 'Doubly Linked List Deep Dive', subject: 'Data Structures', chapter: 'Linked Lists',
    coachName: 'Priya Patel', startTime: new Date(Date.now() + 12 * 60000).toISOString(),
    endTime: new Date(Date.now() + 72 * 60000).toISOString(),
    meetLink: 'https://meet.google.com/abc-defg-hij', isLive: false, batchId: 'b1',
  },
  {
    id: 'lc2', title: 'Binary Search Masterclass', subject: 'Algorithms', chapter: 'Searching',
    coachName: 'Priya Patel', startTime: new Date(Date.now() - 5 * 60000).toISOString(),
    endTime: new Date(Date.now() + 55 * 60000).toISOString(),
    meetLink: 'https://meet.google.com/xyz-uvwx-yz', isLive: true, batchId: 'b1',
  },
];

export const mockLectures: Lecture[] = [
  { id: 'l1', title: 'What is Data Structure?', subject: 'Data Structures', chapter: 'Introduction', duration: '25:14', videoUrl: '', coachName: 'Priya Patel', uploadedAt: '2026-02-20', watched: true },
  { id: 'l2', title: 'Arrays Explained', subject: 'Data Structures', chapter: 'Arrays & Strings', duration: '40:30', videoUrl: '', coachName: 'Priya Patel', uploadedAt: '2026-02-22', watched: true },
  { id: 'l3', title: 'Linked List Basics', subject: 'Data Structures', chapter: 'Linked Lists', duration: '35:45', videoUrl: '', coachName: 'Priya Patel', uploadedAt: '2026-02-28', watched: true },
  { id: 'l4', title: 'Bubble & Selection Sort', subject: 'Algorithms', chapter: 'Sorting', duration: '30:12', videoUrl: '', coachName: 'Priya Patel', uploadedAt: '2026-03-01', watched: true },
  { id: 'l5', title: 'Stack Operations', subject: 'Data Structures', chapter: 'Stacks & Queues', duration: '30:00', videoUrl: '', coachName: 'Priya Patel', uploadedAt: '2026-03-03', watched: false },
];

export const mockMaterials: Material[] = [
  { id: 'm1', title: 'Basic Concepts of DSA', subject: 'Data Structures', chapter: 'Introduction', fileType: 'pdf', fileUrl: '#', fileSize: '2.4 MB', uploadedAt: '2026-02-20' },
  { id: 'm2', title: 'Array Operations Cheatsheet', subject: 'Data Structures', chapter: 'Arrays', fileType: 'notes', fileUrl: '#', fileSize: '1.1 MB', uploadedAt: '2026-02-23' },
  { id: 'm3', title: 'Linked List Notes', subject: 'Data Structures', chapter: 'Linked Lists', fileType: 'pdf', fileUrl: '#', fileSize: '3.2 MB', uploadedAt: '2026-02-28' },
  { id: 'm4', title: 'Sorting Algorithms Slides', subject: 'Algorithms', chapter: 'Sorting', fileType: 'slides', fileUrl: '#', fileSize: '5.8 MB', uploadedAt: '2026-03-01' },
];

const sampleQuestions: QuizQuestion[] = [
  { id: 'q1', question: 'What is the time complexity of accessing an element in an array by index?', options: ['O(1)', 'O(n)', 'O(log n)', 'O(n²)'], correctAnswer: 0 },
  { id: 'q2', question: 'Which data structure uses LIFO principle?', options: ['Queue', 'Stack', 'Linked List', 'Tree'], correctAnswer: 1 },
  { id: 'q3', question: 'What is the worst-case time complexity of Bubble Sort?', options: ['O(n)', 'O(n log n)', 'O(n²)', 'O(log n)'], correctAnswer: 2 },
  { id: 'q4', question: 'Which traversal visits the root node first?', options: ['Inorder', 'Preorder', 'Postorder', 'Level order'], correctAnswer: 1 },
  { id: 'q5', question: 'A linked list node contains?', options: ['Only data', 'Only pointer', 'Data and pointer', 'None'], correctAnswer: 2 },
];

export const mockQuizzes: Quiz[] = [
  { id: 'qz1', title: 'Introduction Quiz', subject: 'Data Structures', chapter: 'Introduction', questions: sampleQuestions.slice(0, 3), totalQuestions: 3, duration: '10 min', completed: true, score: 80 },
  { id: 'qz2', title: 'Array Quiz', subject: 'Data Structures', chapter: 'Arrays', questions: sampleQuestions.slice(0, 4), totalQuestions: 4, duration: '15 min', completed: true, score: 75 },
  { id: 'qz3', title: 'Linked List Quiz', subject: 'Data Structures', chapter: 'Linked Lists', questions: sampleQuestions, totalQuestions: 5, duration: '20 min', completed: false },
  { id: 'qz4', title: 'Sorting Quiz', subject: 'Algorithms', chapter: 'Sorting', questions: sampleQuestions.slice(0, 3), totalQuestions: 3, duration: '10 min', completed: true, score: 100 },
];

export const mockAttendance: AttendanceRecord[] = [
  { id: 'a1', date: '2026-03-03', classTitle: 'Linked List Basics', subject: 'Data Structures', status: 'present', joinTime: '10:02 AM' },
  { id: 'a2', date: '2026-03-01', classTitle: 'Sorting Algorithms', subject: 'Algorithms', status: 'present', joinTime: '10:00 AM' },
  { id: 'a3', date: '2026-02-28', classTitle: 'Array Operations', subject: 'Data Structures', status: 'present', joinTime: '10:05 AM' },
  { id: 'a4', date: '2026-02-26', classTitle: 'Big O Notation', subject: 'Algorithms', status: 'absent' },
  { id: 'a5', date: '2026-02-24', classTitle: 'String Manipulation', subject: 'Data Structures', status: 'present', joinTime: '10:01 AM' },
  { id: 'a6', date: '2026-02-22', classTitle: 'Arrays Deep Dive', subject: 'Data Structures', status: 'present', joinTime: '10:00 AM' },
  { id: 'a7', date: '2026-02-20', classTitle: 'Intro to DSA', subject: 'Data Structures', status: 'present', joinTime: '09:58 AM' },
  { id: 'a8', date: '2026-02-18', classTitle: 'Pointers Basics', subject: 'Data Structures', status: 'absent' },
];

export const mockNotices: Notice[] = [
  { id: 'n1', title: 'Exam Schedule Released', content: 'Mid-term exams will be held from March 15-20. Please check the detailed schedule.', date: '2026-03-03', priority: 'high', author: 'Admin' },
  { id: 'n2', title: 'New Study Material Available', content: 'New notes for Linked Lists have been uploaded.', date: '2026-03-02', priority: 'medium', author: 'Priya Patel' },
  { id: 'n3', title: 'Holiday Announcement', content: 'Classes will be off on March 8 for the festival.', date: '2026-03-01', priority: 'low', author: 'Admin' },
];

export const mockNotifications: Notification[] = [
  { id: 'nt1', title: 'Live Class Starting', message: 'Binary Search Masterclass starts in 10 minutes', time: '5 min ago', read: false, type: 'class' },
  { id: 'nt2', title: 'New Material', message: 'Sorting Algorithms Slides uploaded', time: '1 hour ago', read: false, type: 'material' },
  { id: 'nt3', title: 'Quiz Available', message: 'Linked List Quiz is now available', time: '2 hours ago', read: true, type: 'quiz' },
  { id: 'nt4', title: 'Notice', message: 'Exam schedule has been released', time: '1 day ago', read: true, type: 'notice' },
];

export const mockPayments: Payment[] = [
  { id: 'p1', studentId: '1', studentName: 'Aarav Sharma', amount: 15000, status: 'paid', date: '2026-02-15', batchName: 'DSA Batch 2026' },
  { id: 'p2', studentId: '5', studentName: 'Sneha Gupta', amount: 15000, status: 'paid', date: '2026-02-15', batchName: 'DSA Batch 2026' },
  { id: 'p3', studentId: '6', studentName: 'Rahul Verma', amount: 15000, status: 'pending', date: '2026-03-01', batchName: 'DSA Batch 2026' },
  { id: 'p4', studentId: '1', studentName: 'Aarav Sharma', amount: 15000, status: 'overdue', date: '2026-01-15', batchName: 'DSA Batch 2026' },
];

export const mockActivity: ActivityItem[] = [
  { id: 'act1', message: 'You watched Linked List Basics lecture', time: '2 hours ago', type: 'lecture', icon: '▶️' },
  { id: 'act2', message: 'New notes uploaded: Linked List Notes', time: '5 hours ago', type: 'material', icon: '📄' },
  { id: 'act3', message: 'Quiz available: Linked List Quiz', time: '1 day ago', type: 'quiz', icon: '📝' },
  { id: 'act4', message: 'Attended: Sorting Algorithms class', time: '2 days ago', type: 'class', icon: '✅' },
  { id: 'act5', message: 'Scored 75% in Array Quiz', time: '3 days ago', type: 'quiz', icon: '🎯' },
];
