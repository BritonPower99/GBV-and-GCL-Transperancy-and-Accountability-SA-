import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Mail,
  MessageSquare,
  Plus,
  Presentation,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import type { AccountabilityMetrics } from '../types/civic';
import {
  appendSheetRows,
  clearWorkspaceAccessToken,
  createAccountabilitySheet,
  createDriveTextBrief,
  createGoogleDoc,
  createGooglePresentation,
  createTaskInList,
  deleteDriveFile,
  deleteTaskInList,
  getGoogleDocText,
  getGooglePresentation,
  getSpreadsheetMetadata,
  getWorkspaceAccessToken,
  GOOGLE_CHAT_CONSOLE_URL,
  listChatMessages,
  listChatSpaces,
  listDriveFiles,
  listGmailMessages,
  listTaskLists,
  listTasksInList,
  readSheetRange,
  sendChatMessage,
  sendGmailMessage,
  signInWithGoogleWorkspace,
  subscribeWorkspaceAuthLifecycle,
  toggleTaskCompleted,
  type DriveFileItem,
  type GmailMessageSummary,
  type GoogleChatMessage,
  type GoogleChatSpace,
  type SheetMetadataResult,
  type TaskListItem,
  type WorkspaceTaskItem,
} from '../services/workspace/workspaceClient';

interface WorkspaceViewProps {
  metrics: AccountabilityMetrics;
}

interface PendingConfirmAction {
  title: string;
  summary: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

export function WorkspaceView({ metrics }: WorkspaceViewProps) {
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getWorkspaceAccessToken());
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [activeService, setActiveService] = useState<
    'drive' | 'sheets' | 'gmail' | 'docs_slides' | 'tasks' | 'chat'
  >('drive');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [chatConfigNeeded, setChatConfigNeeded] = useState(false);

  // Explicit User Confirmation Modal state for EVERY destructive/mutating action
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Drive state
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveQuery, setDriveQuery] = useState('');
  const [newBriefName, setNewBriefName] = useState('GBV_GCL_Accountability_Brief.txt');
  const [newBriefBody, setNewBriefBody] = useState('');

  // Sheets state
  const [sheetIdInput, setSheetIdInput] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SheetMetadataResult | null>(null);
  const [selectedTab, setSelectedTab] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [appendCellRow, setAppendCellRow] = useState('Gauteng, Municipal Audit, Open');
  const [newSheetTitle, setNewSheetTitle] = useState('GBV & GCL Accountability Ledger');

  // Gmail state
  const [emails, setEmails] = useState<GmailMessageSummary[]>([]);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');

  // Docs & Slides state
  const [docTitle, setDocTitle] = useState('Parliamentary Oversight Briefing');
  const [docBody, setDocBody] = useState('');
  const [docLookupId, setDocLookupId] = useState('');
  const [loadedDoc, setLoadedDoc] = useState<{ title: string; text: string } | null>(null);
  const [slidesTitle, setSlidesTitle] = useState('SA Public Transparency Presentation');
  const [slidesLookupId, setSlidesLookupId] = useState('');
  const [loadedDeck, setLoadedDeck] = useState<{ title: string; slideCount: number } | null>(null);

  // Tasks state
  const [taskLists, setTaskLists] = useState<TaskListItem[]>([]);
  const [activeTaskListId, setActiveTaskListId] = useState('');
  const [tasks, setTasks] = useState<WorkspaceTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // Chat state
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [activeSpaceName, setActiveSpaceName] = useState('');
  const [chatMessages, setChatMessages] = useState<GoogleChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');

  useEffect(() => {
    return subscribeWorkspaceAuthLifecycle((connected, user) => {
      setNeedsAuth(!connected);
      setUserEmail(user?.email || null);
    });
  }, []);

  const handleWorkspaceSignIn = async () => {
    setIsAuthorizing(true);
    setErrorMsg(null);
    try {
      const res = await signInWithGoogleWorkspace();
      setUserEmail(res.user.email || null);
      setNeedsAuth(false);
      setStatusMsg('Google Workspace authorization active in memory for this session.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to authorize Google Workspace scopes.'
      );
    } finally {
      setIsAuthorizing(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    setErrorMsg(null);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      const e = err as Error & { isChatAppMissing?: boolean; status?: number };
      if (e.isChatAppMissing) setChatConfigNeeded(true);
      if (e.status === 401) setNeedsAuth(true);
      setErrorMsg(e.message || 'Workspace action failed.');
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const runReadOperation = async (fn: () => Promise<void>) => {
    setErrorMsg(null);
    setChatConfigNeeded(false);
    try {
      await fn();
    } catch (err) {
      const e = err as Error & { isChatAppMissing?: boolean; status?: number };
      if (e.isChatAppMissing) setChatConfigNeeded(true);
      if (e.status === 401) setNeedsAuth(true);
      setErrorMsg(e.message || 'Workspace read failed.');
    }
  };

  // --- Official "Sign in with Google" Material Button when unauthenticated ---
  if (needsAuth) {
    return (
      <div className="max-w-3xl mx-auto py-8 space-y-6">
        <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-8 space-y-5 text-center">
          <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
            1P Google Workspace Suite
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
            Connect Google Drive, Sheets, Gmail, Docs, Slides, Tasks &amp; Chat
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 max-w-xl mx-auto leading-relaxed">
            Authorize direct browser access to your Google Workspace files, accountability spreadsheets, civic briefings, Gmail escalations, Tasks checklists, and Chat spaces. OAuth tokens remain strictly in memory and clear automatically when you sign out.
          </p>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleWorkspaceSignIn}
              disabled={isAuthorizing}
              className="gsi-material-button inline-flex items-center gap-3 px-5 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-900 text-sm font-medium shadow-sm hover:bg-stone-50 cursor-pointer disabled:opacity-60"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 shrink-0"
                aria-hidden="true"
              >
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{isAuthorizing ? 'Connecting Workspace...' : 'Sign in with Google'}</span>
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {errorMsg}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-[#10B981]">
              Connected Session · {userEmail || 'Authorized Google Account'}
            </div>
            <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
              Google Workspace Civic Operations
            </h1>
          </div>
          <button
            type="button"
            onClick={() => {
              clearWorkspaceAccessToken();
              setNeedsAuth(true);
            }}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-stone-200 dark:border-white/15 self-start cursor-pointer"
          >
            Disconnect Session Token
          </button>
        </div>

        {/* Service Navigation Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-100 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 overflow-x-auto">
          {(
            [
              { id: 'drive', label: 'Google Drive', icon: FolderOpen },
              { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
              { id: 'gmail', label: 'Gmail', icon: Mail },
              { id: 'docs_slides', label: 'Docs & Slides', icon: FileText },
              { id: 'tasks', label: 'Google Tasks', icon: CheckSquare },
              { id: 'chat', label: 'Google Chat', icon: MessageSquare },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveService(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  activeService === tab.id
                    ? 'bg-white dark:bg-[#181B23] text-stone-900 dark:text-[#D4AF37]'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {statusMsg && (
        <div role="status" className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 space-y-2">
          <div>{errorMsg}</div>
          {chatConfigNeeded && (
            <div className="pt-1 border-t border-rose-500/20 text-[11px] space-y-1">
              <p>
                Google Chat API requires a Business or Enterprise Google Workspace account AND one-time Chat app configuration in Google Cloud Console:
              </p>
              <a
                href={GOOGLE_CHAT_CONSOLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <span>Open Google Chat API Configuration (rational-pixel-wpnh2)</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      )}

      {/* 1. GOOGLE DRIVE */}
      {activeService === 'drive' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold">Drive Files ({driveFiles.length})</h2>
              <div className="flex gap-2">
                <input
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  placeholder="Filter Drive files..."
                  className="px-3 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
                <button
                  type="button"
                  onClick={() => void runReadOperation(async () => setDriveFiles(await listDriveFiles(driveQuery)))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Load Files</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-stone-200 dark:divide-white/10">
              {driveFiles.map((f) => (
                <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{f.name}</div>
                    <div className="font-mono text-[11px] text-stone-500 truncate">{f.mimeType}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {f.webViewLink && (
                      <a
                        href={f.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-700 dark:text-[#10B981] hover:underline"
                      >
                        Open
                      </a>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete Drive file ${f.name}`}
                      onClick={() =>
                        setPendingConfirm({
                          title: `Delete "${f.name}" from Google Drive?`,
                          summary: 'This will permanently delete or remove the selected file from your Google Drive.',
                          confirmLabel: 'Delete File',
                          destructive: true,
                          onConfirm: async () => {
                            await deleteDriveFile(f.id);
                            setDriveFiles((prev) => prev.filter((item) => item.id !== f.id));
                            setStatusMsg(`Deleted Drive file "${f.name}".`);
                          },
                        })
                      }
                      className="text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {driveFiles.length === 0 && (
                <p className="py-4 text-xs text-stone-500">Click "Load Files" to fetch your Google Drive items.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold">Upload Civic Brief to Google Drive</h2>
            <input
              value={newBriefName}
              onChange={(e) => setNewBriefName(e.target.value)}
              placeholder="Filename (.txt)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <textarea
              rows={4}
              value={newBriefBody}
              onChange={(e) => setNewBriefBody(e.target.value)}
              placeholder="Public-interest summary or case notes..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({
                  title: `Create Drive file "${newBriefName}"?`,
                  summary: 'A new text document will be uploaded to your Google Drive root folder.',
                  confirmLabel: 'Upload to Drive',
                  onConfirm: async () => {
                    const file = await createDriveTextBrief(
                      newBriefName.trim() || 'CivicBrief.txt',
                      newBriefBody || 'GBV & GCL Civic Brief'
                    );
                    setDriveFiles((prev) => [file, ...prev]);
                    setStatusMsg(`Created Google Drive file "${file.name}".`);
                  },
                })
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
            >
              Upload Brief to Drive
            </button>
          </div>
        </div>
      )}

      {/* 2. GOOGLE SHEETS */}
      {activeService === 'sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
            <h2 className="text-sm font-display font-bold">Inspect &amp; Append Google Spreadsheet</h2>
            <div className="flex gap-2">
              <input
                value={sheetIdInput}
                onChange={(e) => setSheetIdInput(e.target.value)}
                placeholder="Paste Google Spreadsheet ID..."
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
              <button
                type="button"
                onClick={() =>
                  void runReadOperation(async () => {
                    const meta = await getSpreadsheetMetadata(sheetIdInput.trim());
                    setSheetMeta(meta);
                    const firstTab = meta.sheetTabs[0] || '';
                    setSelectedTab(firstTab);
                    if (firstTab) {
                      setSheetRows(await readSheetRange(meta.spreadsheetId, `${firstTab}!A1:F20`));
                    }
                  })
                }
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                Load Metadata
              </button>
            </div>

            {sheetMeta && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">{sheetMeta.title}</span>
                  <select
                    value={selectedTab}
                    onChange={(e) => {
                      const nextTab = e.target.value;
                      setSelectedTab(nextTab);
                      void runReadOperation(async () => {
                        setSheetRows(await readSheetRange(sheetMeta.spreadsheetId, `${nextTab}!A1:F20`));
                      });
                    }}
                    className="px-2.5 py-1 text-xs rounded border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  >
                    {sheetMeta.sheetTabs.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-x-auto border border-stone-200 dark:border-white/10 rounded-lg">
                  <table className="w-full text-xs">
                    <tbody>
                      {sheetRows.map((row, idx) => (
                        <tr key={idx} className="border-b border-stone-200 dark:border-white/10">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-2.5 py-1.5">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex gap-2">
                  <input
                    value={appendCellRow}
                    onChange={(e) => setAppendCellRow(e.target.value)}
                    placeholder="Comma-separated row values..."
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        title: `Append row to tab "${selectedTab}"?`,
                        summary: `This will write 1 row (${appendCellRow}) into "${sheetMeta.title}".`,
                        confirmLabel: 'Append Row',
                        onConfirm: async () => {
                          const cols = appendCellRow.split(',').map((s) => s.trim());
                          await appendSheetRows(sheetMeta.spreadsheetId, selectedTab, [cols]);
                          setSheetRows(await readSheetRange(sheetMeta.spreadsheetId, `${selectedTab}!A1:F20`));
                          setStatusMsg(`Appended row to "${selectedTab}".`);
                        },
                      })
                    }
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
                  >
                    Append Row
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold">Export Live Accountability Metrics to New Sheet</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Creates a structured Google Sheet seeded with current Total Cases ({metrics.totalReports}), Resolved ({metrics.resolvedCount}), and Avg Response ({metrics.avgResponseHours}h).
            </p>
            <input
              value={newSheetTitle}
              onChange={(e) => setNewSheetTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({
                  title: `Create Google Sheet "${newSheetTitle}"?`,
                  summary: 'Creates a new spreadsheet in your Google Drive populated with live platform accountability KPIs.',
                  confirmLabel: 'Create Sheet',
                  onConfirm: async () => {
                    const res = await createAccountabilitySheet(newSheetTitle, [
                      ['Metric', 'Value', 'Exported At'],
                      ['Total Reported Cases', String(metrics.totalReports), new Date().toISOString()],
                      ['Resolved Incidents', String(metrics.resolvedCount), new Date().toISOString()],
                      ['Average Response Hours', `${metrics.avgResponseHours}h`, new Date().toISOString()],
                    ]);
                    setSheetIdInput(res.spreadsheetId);
                    setStatusMsg(`Created Google Sheet (${res.spreadsheetId}).`);
                  },
                })
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              Export Accountability Ledger
            </button>
          </div>
        </div>
      )}

      {/* 3. GMAIL */}
      {activeService === 'gmail' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-bold">Recent Gmail Threads ({emails.length})</h2>
              <button
                type="button"
                onClick={() => void runReadOperation(async () => setEmails(await listGmailMessages(8)))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Inbox</span>
              </button>
            </div>
            <div className="divide-y divide-stone-200 dark:divide-white/10">
              {emails.map((m) => (
                <div key={m.id} className="py-2.5 space-y-0.5 text-xs">
                  <div className="font-semibold">{m.subject}</div>
                  <div className="font-mono text-[11px] text-stone-500">{m.from}</div>
                  <p className="text-stone-600 dark:text-stone-400 line-clamp-2">{m.snippet}</p>
                </div>
              ))}
              {emails.length === 0 && (
                <p className="py-4 text-xs text-stone-500">Click "Refresh Inbox" to read recent Gmail messages.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold">Compose &amp; Send Oversight Email</h2>
            <input
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="Recipient email (e.g. oversight@org.za)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <input
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Subject"
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <textarea
              rows={4}
              value={emailBody}
              onChange={(e) => setEmailBody(e.target.value)}
              placeholder="Message body..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <button
              type="button"
              disabled={!emailTo.trim() || !emailSubject.trim()}
              onClick={() =>
                setPendingConfirm({
                  title: `Send email to ${emailTo}?`,
                  summary: `Subject: "${emailSubject}". This will immediately send an email via your Gmail account.`,
                  confirmLabel: 'Send Email',
                  onConfirm: async () => {
                    const sent = await sendGmailMessage(emailTo.trim(), emailSubject.trim(), emailBody);
                    setStatusMsg(`Email dispatched via Gmail (ID: ${sent.id}).`);
                    setEmailTo('');
                    setEmailSubject('');
                    setEmailBody('');
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Review &amp; Send Email</span>
            </button>
          </div>
        </div>
      )}

      {/* 4. GOOGLE DOCS & SLIDES */}
      {activeService === 'docs_slides' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#D4AF37]" />
              <span>Google Docs Briefing Authoring</span>
            </h2>
            <input
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Document Title"
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <textarea
              rows={3}
              value={docBody}
              onChange={(e) => setDocBody(e.target.value)}
              placeholder="Initial oversight report text..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({
                  title: `Create Google Doc "${docTitle}"?`,
                  summary: 'Creates a new Google Document in your account with the entered briefing text.',
                  confirmLabel: 'Create Google Doc',
                  onConfirm: async () => {
                    const doc = await createGoogleDoc(docTitle, docBody);
                    setDocLookupId(doc.documentId);
                    setStatusMsg(`Created Google Doc "${doc.title}" (ID: ${doc.documentId}).`);
                  },
                })
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              Create Briefing Doc
            </button>

            <div className="pt-3 border-t border-stone-200 dark:border-white/10 flex gap-2">
              <input
                value={docLookupId}
                onChange={(e) => setDocLookupId(e.target.value)}
                placeholder="Inspect Google Doc ID..."
                className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
              <button
                type="button"
                onClick={() =>
                  void runReadOperation(async () => setLoadedDoc(await getGoogleDocText(docLookupId.trim())))
                }
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-white/15 cursor-pointer"
              >
                Read Doc
              </button>
            </div>
            {loadedDoc && (
              <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] text-xs space-y-1">
                <div className="font-semibold">{loadedDoc.title}</div>
                <p className="text-stone-600 dark:text-stone-400 whitespace-pre-wrap">{loadedDoc.text || '(Empty document)'}</p>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold flex items-center gap-2">
              <Presentation className="w-4 h-4 text-[#10B981]" />
              <span>Google Slides Presentation Decks</span>
            </h2>
            <input
              value={slidesTitle}
              onChange={(e) => setSlidesTitle(e.target.value)}
              placeholder="Presentation Title"
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
            />
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({
                  title: `Create Google Slides deck "${slidesTitle}"?`,
                  summary: 'Creates a new Google Slides presentation in your Workspace Drive.',
                  confirmLabel: 'Create Presentation',
                  onConfirm: async () => {
                    const deck = await createGooglePresentation(slidesTitle);
                    setSlidesLookupId(deck.presentationId);
                    setStatusMsg(`Created Google Slides deck "${deck.title}" (ID: ${deck.presentationId}).`);
                  },
                })
              }
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer"
            >
              Create Slides Deck
            </button>

            <div className="pt-3 border-t border-stone-200 dark:border-white/10 flex gap-2">
              <input
                value={slidesLookupId}
                onChange={(e) => setSlidesLookupId(e.target.value)}
                placeholder="Inspect Presentation ID..."
                className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
              <button
                type="button"
                onClick={() =>
                  void runReadOperation(async () =>
                    setLoadedDeck(await getGooglePresentation(slidesLookupId.trim()))
                  )
                }
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-stone-200 dark:border-white/15 cursor-pointer"
              >
                Inspect Deck
              </button>
            </div>
            {loadedDeck && (
              <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#090A0D] text-xs">
                <span className="font-semibold">{loadedDeck.title}</span> · {loadedDeck.slideCount} slides
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. GOOGLE TASKS */}
      {activeService === 'tasks' && (
        <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-display font-bold">Case Follow-Up Action Items (Google Tasks)</h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  void runReadOperation(async () => {
                    const lists = await listTaskLists();
                    setTaskLists(lists);
                    if (lists[0]) {
                      setActiveTaskListId(lists[0].id);
                      setTasks(await listTasksInList(lists[0].id));
                    }
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Load Tasks</span>
              </button>
            </div>
          </div>

          {taskLists.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {taskLists.map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  onClick={() => {
                    setActiveTaskListId(tl.id);
                    void runReadOperation(async () => setTasks(await listTasksInList(tl.id)));
                  }}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer ${
                    activeTaskListId === tl.id
                      ? 'border-[#D4AF37] text-[#D4AF37]'
                      : 'border-stone-200 dark:border-white/15'
                  }`}
                >
                  {tl.title}
                </button>
              ))}
            </div>
          )}

          {activeTaskListId && (
            <div className="flex gap-2">
              <input
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="New case verification or referral follow-up task..."
                className="flex-1 px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
              />
              <button
                type="button"
                disabled={!newTaskTitle.trim()}
                onClick={() =>
                  setPendingConfirm({
                    title: `Add Google Task "${newTaskTitle}"?`,
                    summary: 'Creates a new action item in your selected Google Tasks list.',
                    confirmLabel: 'Create Task',
                    onConfirm: async () => {
                      const created = await createTaskInList(activeTaskListId, newTaskTitle.trim());
                      setTasks((prev) => [created, ...prev]);
                      setNewTaskTitle('');
                      setStatusMsg(`Added Google Task "${created.title}".`);
                    },
                  })
                }
                className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>
          )}

          <div className="divide-y divide-stone-200 dark:divide-white/10">
            {tasks.map((t) => {
              const done = t.status === 'completed';
              return (
                <div key={t.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        title: `Mark task "${t.title}" as ${done ? 'incomplete' : 'completed'}?`,
                        summary: 'Updates the task status directly in your Google Tasks list.',
                        confirmLabel: 'Update Task',
                        onConfirm: async () => {
                          const updated = await toggleTaskCompleted(activeTaskListId, t.id, !done);
                          setTasks((prev) => prev.map((item) => (item.id === t.id ? updated : item)));
                        },
                      })
                    }
                    className="flex items-center gap-2 text-left cursor-pointer"
                  >
                    <Check className={`w-4 h-4 ${done ? 'text-[#10B981]' : 'text-stone-400'}`} />
                    <span className={done ? 'line-through text-stone-400' : ''}>{t.title}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete task ${t.title}`}
                    onClick={() =>
                      setPendingConfirm({
                        title: `Delete task "${t.title}"?`,
                        summary: 'Permanently removes this item from your Google Tasks list.',
                        confirmLabel: 'Delete Task',
                        destructive: true,
                        onConfirm: async () => {
                          await deleteTaskInList(activeTaskListId, t.id);
                          setTasks((prev) => prev.filter((item) => item.id !== t.id));
                        },
                      })
                    }
                    className="text-rose-600 dark:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. GOOGLE CHAT */}
      {activeService === 'chat' && (
        <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-bold">Google Chat Workspace Spaces</h2>
              <p className="text-[11px] text-stone-500">
                Requires a Business/Enterprise Google Workspace account and Chat app setup in Cloud Console.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                void runReadOperation(async () => {
                  const spaces = await listChatSpaces();
                  setChatSpaces(spaces);
                  if (spaces[0]) {
                    setActiveSpaceName(spaces[0].name);
                    setChatMessages(await listChatMessages(spaces[0].name));
                  }
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#D4AF37] text-[#090A0D] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Load Spaces</span>
            </button>
          </div>

          {chatSpaces.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {chatSpaces.map((sp) => (
                <button
                  key={sp.name}
                  type="button"
                  onClick={() => {
                    setActiveSpaceName(sp.name);
                    void runReadOperation(async () => setChatMessages(await listChatMessages(sp.name)));
                  }}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer ${
                    activeSpaceName === sp.name
                      ? 'border-[#10B981] text-[#10B981]'
                      : 'border-stone-200 dark:border-white/15'
                  }`}
                >
                  {sp.displayName || sp.name}
                </button>
              ))}
            </div>
          )}

          {activeSpaceName && (
            <div className="space-y-3">
              <div className="space-y-2 max-h-60 overflow-y-auto border border-stone-200 dark:border-white/10 rounded-lg p-3">
                {chatMessages.map((msg) => (
                  <div key={msg.name} className="text-xs border-b border-stone-200 dark:border-white/10 pb-2 last:border-0">
                    <div>{msg.text || '(Attachment or event)'}</div>
                    {msg.createTime && (
                      <div className="font-mono text-[10px] text-stone-500">{msg.createTime}</div>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Post civic alert to selected Google Chat space..."
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-white/15 bg-stone-50 dark:bg-[#090A0D]"
                />
                <button
                  type="button"
                  disabled={!chatDraft.trim()}
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Post message to Google Chat space?',
                      summary: `Send "${chatDraft}" to ${activeSpaceName}.`,
                      confirmLabel: 'Send Chat Message',
                      onConfirm: async () => {
                        const created = await sendChatMessage(activeSpaceName, chatDraft.trim());
                        setChatMessages((prev) => [created, ...prev]);
                        setChatDraft('');
                        setStatusMsg('Posted message to Google Chat space.');
                      },
                    })
                  }
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] cursor-pointer disabled:opacity-50"
                >
                  Send to Space
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MANDATORY DESTRUCTIVE / MUTATING ACTION CONFIRMATION DIALOG */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pendingConfirm.title}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-xl border border-stone-200 dark:border-[#D4AF37]/40 bg-white dark:bg-[#12141A] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  pendingConfirm.destructive ? 'text-rose-500' : 'text-[#D4AF37]'
                }`}
              />
              <div className="space-y-1">
                <h3 className="text-base font-display font-bold text-stone-900 dark:text-[#F4F1EA]">
                  {pendingConfirm.title}
                </h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {pendingConfirm.summary}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200 dark:border-white/10">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-white/15 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirmedAction}
                className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50 ${
                  pendingConfirm.destructive
                    ? 'bg-rose-700 text-white'
                    : 'bg-[#D4AF37] text-[#090A0D]'
                }`}
              >
                {confirmBusy ? 'Executing...' : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
