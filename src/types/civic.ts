export type Province =
  | 'Gauteng'
  | 'Western Cape'
  | 'KwaZulu-Natal'
  | 'Eastern Cape'
  | 'Limpopo'
  | 'Mpumalanga'
  | 'Free State'
  | 'North West'
  | 'Northern Cape'
  | 'National';

export const PROVINCES: Province[] = [
  'Gauteng',
  'Western Cape',
  'KwaZulu-Natal',
  'Eastern Cape',
  'Limpopo',
  'Mpumalanga',
  'Free State',
  'North West',
  'Northern Cape',
  'National',
];

export type CivicRole =
  | 'Citizen Observer'
  | 'Community Advocate'
  | 'Legal Aid Volunteer'
  | 'Investigative Journalist'
  | 'Oversight Coordinator';

export const CIVIC_ROLES: CivicRole[] = [
  'Citizen Observer',
  'Community Advocate',
  'Legal Aid Volunteer',
  'Investigative Journalist',
  'Oversight Coordinator',
];

export type PostCategory =
  | 'GBV Support & Incident'
  | 'Government Corruption & Lawlessness'
  | 'Community Action'
  | 'Legal & Policy';

export const POST_CATEGORIES: PostCategory[] = [
  'GBV Support & Incident',
  'Government Corruption & Lawlessness',
  'Community Action',
  'Legal & Policy',
];

export type ReportCategory =
  | 'Gender-Based Violence (GBV)'
  | 'Government Corruption'
  | 'Lawlessness & Misconduct'
  | 'Public Service Neglect';

export const REPORT_CATEGORIES: ReportCategory[] = [
  'Gender-Based Violence (GBV)',
  'Government Corruption',
  'Lawlessness & Misconduct',
  'Public Service Neglect',
];

export type ReportUrgency = 'Standard' | 'High Priority' | 'Immediate Safety Risk';

export type ReportStatus = 'Submitted' | 'Under Review' | 'Escalated' | 'Resolved';

export type VerificationStatus = 'Community Report' | 'Under Review' | 'Verified Evidence';

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole?: string;
  body: string;
  createdAt: string;
}

export interface CivicPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorAvatar?: string;
  isAnonymous: boolean;
  category: PostCategory;
  province: Province;
  title: string;
  content: string;
  mediaType: 'text' | 'image' | 'reel';
  mediaUrl?: string;
  reelDurationSec?: number;
  reelCaptions?: string[];
  verificationStatus: VerificationStatus;
  likesCount: number;
  solidarityCount: number;
  commentsCount: number;
  sharesCount: number;
  comments: PostComment[];
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedPayload {
  algorithm: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export interface IncidentReport {
  id: string;
  trackingCode: string;
  zkCommitment: string;
  isAnonymous: boolean;
  isZeroKnowledge: boolean;
  category: ReportCategory;
  urgency: ReportUrgency;
  province: Province;
  municipality: string;
  title: string;
  publicSummary: string;
  encryptedDetails?: EncryptedPayload;
  status: ReportStatus;
  responseHours: number | null;
  followUpNotes: Array<{
    id: string;
    createdAt: string;
    encryptedNote?: EncryptedPayload;
    statusAtNote: ReportStatus;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  body: string;
  linkedTrackingCode?: string;
  reactions: Record<string, number>;
  createdAt: string;
}

export interface ChatChannel {
  id: string;
  name: string;
  description: string;
  topic: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  civicRole: CivicRole;
  province: Province;
  bio: string;
  anonymousByDefault: boolean;
  avatarUrl: string;
  email?: string;
  notifyOnUpdate: boolean;
  isAuthenticated: boolean;
}

export interface AccountabilityMetrics {
  totalReports: number;
  resolvedCount: number;
  activeCount: number;
  escalatedCount: number;
  anonymousCount: number;
  resolutionRatePct: number;
  avgResponseHours: number;
  medianResponseHours: number;
  byProvince: Array<{
    province: Province;
    total: number;
    resolved: number;
    escalated: number;
    avgResponseHours: number;
  }>;
  byCategory: Array<{
    category: ReportCategory;
    count: number;
    resolved: number;
    sharePct: number;
  }>;
  byStatus: Array<{
    status: ReportStatus;
    count: number;
  }>;
  dailySeries: Array<{
    date: string;
    label: string;
    reported: number;
    resolved: number;
  }>;
  responseBuckets: Array<{
    label: string;
    count: number;
  }>;
}
