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

export type PipelineStage =
  | 'Submitted'
  | 'Under Review'
  | 'Documentation'
  | 'Requested'
  | 'Referred'
  | 'Published Update'
  | 'Resolved';

export const PIPELINE_STAGES: PipelineStage[] = [
  'Submitted',
  'Under Review',
  'Documentation',
  'Requested',
  'Referred',
  'Published Update',
  'Resolved',
];

export type FactClassification =
  | 'Verified Official Record'
  | 'Corroborated Evidence'
  | 'Allegation — Unverified'
  | 'Community Dispatch';

export type FactTier =
  | 'Allegation (Unverified)'
  | 'Under Investigation'
  | 'Verified Official Finding';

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
  mediaType: 'text' | 'image' | 'reel' | 'audio';
  mediaUrl?: string;
  externalVideoUrl?: string;
  audioDurationSec?: number;
  reelDurationSec?: number;
  reelCaptions?: string[];
  factClassification: FactClassification;
  contentWarning?: string;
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
  pipelineStage: PipelineStage;
  factTier: FactTier;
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
  interests: string[];
  savedPostIds: string[];
  email?: string;
  notifyOnUpdate: boolean;
  isAuthenticated: boolean;
}

export interface EvidenceRecord {
  id: string;
  trackingCode: string;
  title: string;
  summary: string;
  classification: 'Verified Official Finding' | 'Corroborated Document' | 'Allegation — Unverified';
  category: ReportCategory;
  province: Province;
  sourceRef: string;
  externalUrl?: string;
  sha256Hash: string;
  publishedBy: string;
  timeline: Array<{ date: string; event: string }>;
  createdAt: string;
}

export interface ModerationFlag {
  id: string;
  targetId: string;
  targetType: 'post' | 'comment' | 'report';
  targetTitle: string;
  reason: string;
  reporterId: string;
  reporterName: string;
  status: 'Open' | 'Content Warning Added' | 'Removed' | 'Dismissed';
  createdAt: string;
  updatedAt: string;
}

export type OrgStaffRole = 'Super Admin' | 'Compliance Officer' | 'Moderation Lead' | 'Case Analyst';

export interface OrgRole {
  id: string;
  email: string;
  role: OrgStaffRole;
  active: boolean;
  approvedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface SignInLog {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  provider: string;
  isOrgAdmin: boolean;
  timestamp: string;
}

export interface WorkflowRule {
  id: string;
  name: string;
  trigger: string;
  action: string;
  enabled: boolean;
  executionsCount: number;
  lastTriggeredAt?: string;
}

export interface GovernanceFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface GovernanceConfig {
  popiaPolicyTitle: string;
  popiaSummary: string;
  termsSummary: string;
  allegationNotice: string;
  faqs: GovernanceFaqItem[];
  powerDevCredit: {
    studio: string;
    established: string;
    email: string;
    adminDeskPhone: string;
    reportingLinePhone: string;
  };
  updatedAt: string;
}

export interface AdminAlert {
  id: string;
  kind: 'report' | 'moderation' | 'workflow';
  title: string;
  summary: string;
  trackingCode?: string;
  urgency?: ReportUrgency;
  createdAt: string;
  read: boolean;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ResearchResult {
  query: string;
  summary: string;
  lawsAndUpdates: string[];
  sources: GroundingSource[];
  generatedAt: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: GroundingSource[];
  suggestedView?: string;
  createdAt: string;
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
