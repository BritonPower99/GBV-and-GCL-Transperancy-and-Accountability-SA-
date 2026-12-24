import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '../../firebase';

// Deduplicated user-facing Google Workspace scopes matching provisioned OAuth client
export const WORKSPACE_SCOPES: string[] = [
  // Google Drive
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  // Google Sheets
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  // Gmail
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.compose',
  // Google Docs
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/documents.readonly',
  // Google Slides
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/presentations.readonly',
  // Google Tasks
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
  // Google Chat
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages',
  'https://www.googleapis.com/auth/chat.messages.create',
  'https://www.googleapis.com/auth/chat.messages.readonly',
];

export const GOOGLE_CHAT_CONSOLE_URL =
  'https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=rational-pixel-wpnh2';

// Strictly in-memory OAuth access token cache — NEVER persisted to localStorage or sessionStorage
let cachedWorkspaceAccessToken: string | null = null;
let isAuthorizingWorkspace = false;

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  cachedWorkspaceAccessToken = null;
}

export function subscribeWorkspaceAuthLifecycle(
  onStatusChange: (connected: boolean, user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedWorkspaceAccessToken = null;
      onStatusChange(false, null);
    } else if (!isAuthorizingWorkspace) {
      onStatusChange(Boolean(cachedWorkspaceAccessToken), user);
    }
  });
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent',
    include_granted_scopes: 'true',
  });

  isAuthorizingWorkspace = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return a Workspace OAuth access token.');
    }
    cachedWorkspaceAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isAuthorizingWorkspace = false;
  }
}

async function workspaceFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = cachedWorkspaceAccessToken;
  if (!token) {
    throw new Error('Sign in with Google Workspace first to authorize API access.');
  }
  const resp = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { message: text };
  }

  if (!resp.ok) {
    if (resp.status === 401) {
      cachedWorkspaceAccessToken = null;
    }
    const apiErr = (json.error as { message?: string; status?: string }) || {};
    const msg = apiErr.message || String(json.message || `Workspace API error (${resp.status})`);
    const err = new Error(msg) as Error & { status?: number; isChatAppMissing?: boolean };
    err.status = resp.status;
    if (
      url.includes('chat.googleapis.com') &&
      (resp.status === 404 || msg.toLowerCase().includes('chat app not found'))
    ) {
      err.isChatAppMissing = true;
    }
    throw err;
  }
  return json as T;
}

// --- 1. Google Drive ---
export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

export async function listDriveFiles(query = ''): Promise<DriveFileItem[]> {
  const qClause = query.trim()
    ? `trashed=false and name contains '${query.trim().replace(/'/g, "\\'")}'`
    : 'trashed=false';
  const params = new URLSearchParams({
    pageSize: '20',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)',
    q: qClause,
  });
  const data = await workspaceFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`
  );
  return data.files || [];
}

export async function createDriveTextBrief(name: string, content: string): Promise<DriveFileItem> {
  const metadata = { name, mimeType: 'text/plain' };
  const boundary = 'powerdev_civic_multipart_' + Date.now();
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n` +
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;

  return workspaceFetch<DriveFileItem>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink',
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    }
  );
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const token = cachedWorkspaceAccessToken;
  if (!token) throw new Error('Sign in with Google Workspace first.');
  const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok && resp.status !== 204) {
    throw new Error(`Failed to delete Drive file (HTTP ${resp.status}).`);
  }
}

// --- 2. Google Sheets ---
export interface SheetMetadataResult {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheetTabs: string[];
}

export async function getSpreadsheetMetadata(spreadsheetId: string): Promise<SheetMetadataResult> {
  const data = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`
  );
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl,
    sheetTabs: (data.sheets || []).map((s) => s.properties?.title || 'Sheet1'),
  };
}

export async function readSheetRange(spreadsheetId: string, range: string): Promise<string[][]> {
  const data = await workspaceFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`
  );
  return data.values || [];
}

export async function createAccountabilitySheet(
  title: string,
  rows: string[][]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await workspaceFetch<{ spreadsheetId: string; spreadsheetUrl: string; sheets?: Array<{ properties?: { title?: string } }> }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: { title },
      }),
    }
  );
  const firstTab = created.sheets?.[0]?.properties?.title || 'Sheet1';
  if (rows.length > 0) {
    await workspaceFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        created.spreadsheetId
      )}/values/${encodeURIComponent(`${firstTab}!A1`)}:append?valueInputOption=USER_ENTERED`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: rows }),
      }
    );
  }
  return { spreadsheetId: created.spreadsheetId, spreadsheetUrl: created.spreadsheetUrl };
}

export async function appendSheetRows(
  spreadsheetId: string,
  tabName: string,
  rows: string[][]
): Promise<void> {
  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${tabName}!A1`)}:append?valueInputOption=USER_ENTERED`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: rows }),
    }
  );
}

// --- 3. Gmail ---
export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export async function listGmailMessages(maxResults = 10): Promise<GmailMessageSummary[]> {
  const list = await workspaceFetch<{ messages?: Array<{ id: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`
  );
  const ids = (list.messages || []).slice(0, maxResults).map((m) => m.id);
  const detailed = await Promise.all(
    ids.map((id) =>
      workspaceFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`
      )
    )
  );
  return detailed.map((m) => {
    const hdrs = m.payload?.headers || [];
    const getH = (n: string) => hdrs.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value || '';
    return {
      id: m.id,
      threadId: m.threadId,
      subject: getH('Subject') || '(No Subject)',
      from: getH('From') || 'Unknown Sender',
      date: getH('Date'),
      snippet: m.snippet || '',
    };
  });
}

export async function sendGmailMessage(to: string, subject: string, bodyText: string): Promise<{ id: string }> {
  const mime = [
    `To: ${to.replace(/[\r\n]/g, '')}`,
    `Subject: ${subject.replace(/[\r\n]/g, '')}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
  ].join('\r\n');
  const raw = btoa(unescape(encodeURIComponent(mime)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return workspaceFetch<{ id: string }>('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw }),
  });
}

// --- 4. Google Docs ---
export async function createGoogleDoc(title: string, initialText: string): Promise<{ documentId: string; title: string }> {
  const doc = await workspaceFetch<{ documentId: string; title: string }>(
    'https://docs.googleapis.com/v1/documents',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    }
  );
  if (initialText.trim()) {
    await workspaceFetch(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(doc.documentId)}:batchUpdate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [{ insertText: { location: { index: 1 }, text: initialText } }],
        }),
      }
    );
  }
  return doc;
}

export async function getGoogleDocText(documentId: string): Promise<{ title: string; text: string }> {
  const doc = await workspaceFetch<{
    title?: string;
    body?: { content?: Array<{ paragraph?: { elements?: Array<{ textRun?: { content?: string } }> } }> };
  }>(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`);
  const text = (doc.body?.content || [])
    .flatMap((c) => c.paragraph?.elements || [])
    .map((el) => el.textRun?.content || '')
    .join('');
  return { title: doc.title || 'Google Doc', text };
}

// --- 5. Google Slides ---
export async function createGooglePresentation(title: string): Promise<{ presentationId: string; title: string }> {
  return workspaceFetch<{ presentationId: string; title: string }>(
    'https://slides.googleapis.com/v1/presentations',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    }
  );
}

export async function getGooglePresentation(presentationId: string): Promise<{
  title: string;
  slideCount: number;
}> {
  const deck = await workspaceFetch<{ title?: string; slides?: unknown[] }>(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`
  );
  return { title: deck.title || 'Presentation', slideCount: (deck.slides || []).length };
}

// --- 6. Google Tasks ---
export interface TaskListItem {
  id: string;
  title: string;
}
export interface WorkspaceTaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
}

export async function listTaskLists(): Promise<TaskListItem[]> {
  const data = await workspaceFetch<{ items?: TaskListItem[] }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists'
  );
  return data.items || [];
}

export async function listTasksInList(tasklistId: string): Promise<WorkspaceTaskItem[]> {
  const data = await workspaceFetch<{ items?: WorkspaceTaskItem[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(tasklistId)}/tasks`
  );
  return data.items || [];
}

export async function createTaskInList(
  tasklistId: string,
  title: string,
  notes?: string
): Promise<WorkspaceTaskItem> {
  return workspaceFetch<WorkspaceTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(tasklistId)}/tasks`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, notes }),
    }
  );
}

export async function toggleTaskCompleted(
  tasklistId: string,
  taskId: string,
  completed: boolean
): Promise<WorkspaceTaskItem> {
  return workspaceFetch<WorkspaceTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      tasklistId
    )}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: completed ? 'completed' : 'needsAction' }),
    }
  );
}

export async function deleteTaskInList(tasklistId: string, taskId: string): Promise<void> {
  const token = cachedWorkspaceAccessToken;
  if (!token) throw new Error('Sign in with Google Workspace first.');
  const resp = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      tasklistId
    )}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!resp.ok && resp.status !== 204) {
    throw new Error(`Failed to delete task (HTTP ${resp.status}).`);
  }
}

// --- 7. Google Chat ---
export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  spaceType?: string;
}

export interface GoogleChatMessage {
  name: string;
  text?: string;
  createTime?: string;
}

export async function listChatSpaces(): Promise<GoogleChatSpace[]> {
  const data = await workspaceFetch<{ spaces?: GoogleChatSpace[] }>(
    'https://chat.googleapis.com/v1/spaces'
  );
  return data.spaces || [];
}

export async function listChatMessages(spaceName: string): Promise<GoogleChatMessage[]> {
  const cleanSpace = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  const data = await workspaceFetch<{ messages?: GoogleChatMessage[] }>(
    `https://chat.googleapis.com/v1/${cleanSpace}/messages?pageSize=20`
  );
  return data.messages || [];
}

export async function sendChatMessage(spaceName: string, text: string): Promise<GoogleChatMessage> {
  const cleanSpace = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  return workspaceFetch<GoogleChatMessage>(`https://chat.googleapis.com/v1/${cleanSpace}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}
