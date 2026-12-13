import { useEffect, useRef, useState } from 'react';
import { Hash, Send, ThumbsUp, Users, Wifi, WifiOff } from 'lucide-react';
import { CHAT_CHANNELS } from '../data/seedData';
import type { ChatMessage, UserProfile } from '../types/civic';
import type { PresenceInfo } from '../hooks/useCivicHub';

interface ChatViewProps {
  activeChannel: string;
  messagesByChannel: Record<string, ChatMessage[]>;
  presence: PresenceInfo;
  wsConnected: boolean;
  profile: UserProfile;
  onSwitchChannel: (channelId: string) => Promise<void>;
  onSendMessage: (payload: {
    channelId: string;
    senderId: string;
    senderName: string;
    senderRole: string;
    body: string;
    linkedTrackingCode?: string;
  }) => Promise<void>;
  onReactMessage: (channelId: string, messageId: string) => void;
  onLookupTrackingCode: (code: string) => void;
}

export function ChatView({
  activeChannel,
  messagesByChannel,
  presence,
  wsConnected,
  profile,
  onSwitchChannel,
  onSendMessage,
  onReactMessage,
  onLookupTrackingCode,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [linkedCode, setLinkedCode] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const channelMeta = CHAT_CHANNELS.find((c) => c.id === activeChannel) || CHAT_CHANNELS[0];
  const messages = messagesByChannel[activeChannel] || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeChannel]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setSendError(null);
    setSending(true);
    try {
      await onSendMessage({
        channelId: activeChannel,
        senderId: profile.uid,
        senderName: profile.anonymousByDefault ? `${profile.displayName} (Alias)` : profile.displayName,
        senderRole: profile.civicRole,
        body: trimmed,
        linkedTrackingCode: linkedCode.trim() ? linkedCode.trim().toUpperCase() : undefined,
      });
      setDraft('');
      setLinkedCode('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-950 dark:text-white">
            Live Community Coordination Chat
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Real-time WebSocket channels for survivor routing, oversight verification, and legal aid.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-700 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            {wsConnected ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-600" />
            )}
            <span>{wsConnected ? 'Live Socket Connected' : 'Reconnecting'}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <Users className="w-3.5 h-3.5" />
            <span>{presence.onlineCount} active</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Channel Selector */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
          <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 px-2 pb-1">
            Civic Channels
          </h2>
          {CHAT_CHANNELS.map((channel) => {
            const isSelected = channel.id === activeChannel;
            const count = presence.channelCounts[channel.id] || 0;
            return (
              <button
                key={channel.id}
                type="button"
                onClick={() => onSwitchChannel(channel.id)}
                className={`w-full text-left p-3 rounded-lg transition-colors ${
                  isSelected
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-900 dark:text-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                    <Hash className="w-3.5 h-3.5 opacity-75" />
                    <span>{channel.name}</span>
                  </span>
                  {count > 0 && (
                    <span className="text-[11px] font-mono tabular-nums opacity-75">{count}</span>
                  )}
                </div>
                <p
                  className={`text-xs mt-1 leading-snug ${
                    isSelected ? 'text-slate-200 dark:text-slate-700' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {channel.description}
                </p>
              </button>
            );
          })}
        </aside>

        {/* Active Channel Stream */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[600px]">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-display font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
              <Hash className="w-4 h-4 text-rose-700 dark:text-rose-400" />
              <span>{channelMeta.name}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{channelMeta.topic}</p>
          </div>

          <div
            className="flex-1 overflow-y-auto p-5 space-y-4"
            data-testid="chat-message-list"
          >
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No messages in this channel yet. Start the coordination thread below.
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/75 dark:border-slate-800 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {msg.senderName} ·{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">{msg.senderRole}</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString('en-ZA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">{msg.body}</p>

                  <div className="flex items-center justify-between pt-1">
                    {msg.linkedTrackingCode ? (
                      <button
                        type="button"
                        onClick={() => onLookupTrackingCode(msg.linkedTrackingCode!)}
                        className="text-xs font-mono font-semibold text-rose-700 dark:text-rose-400 hover:underline"
                      >
                        Case Ref: {msg.linkedTrackingCode}
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={() => onReactMessage(activeChannel, msg.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-2 py-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800"
                    >
                      <ThumbsUp className="w-3 h-3" />
                      <span className="font-mono tabular-nums">{msg.reactions['1'] || 0}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
          >
            {sendError && (
              <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                {sendError}
              </p>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                aria-label="Channel message"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Message #${channelMeta.name}...`}
                maxLength={800}
                className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
              <input
                type="text"
                aria-label="Optional case tracking code"
                value={linkedCode}
                onChange={(e) => setLinkedCode(e.target.value)}
                placeholder="Ref (ANON-...)"
                maxLength={32}
                className="sm:w-36 px-3 py-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-600"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
