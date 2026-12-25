import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Hash, Send, Shield, ThumbsUp, Users, Wifi, WifiOff } from 'lucide-react';
import { CHAT_CHANNELS } from '../data/seedData';
import type { ChatMessage, UserProfile } from '../types/civic';
import type { PresenceInfo } from '../hooks/useCivicHub';
import { evaluateOnDeviceConversationRisk } from '../utils/scamShieldLocal';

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
  onInspectInScamShield?: () => void;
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
  onInspectInScamShield,
}: ChatViewProps) {
  const [draft, setDraft] = useState('');
  const [linkedCode, setLinkedCode] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const channelMeta = CHAT_CHANNELS.find((c) => c.id === activeChannel) || CHAT_CHANNELS[0];
  const messages = messagesByChannel[activeChannel] || [];

  // Stage 1 On-Device Screening: inspects channel messages & user draft locally with 0 bytes egress
  const draftLocalCheck = useMemo(() => {
    if (draft.trim().length < 8) return null;
    const res = evaluateOnDeviceConversationRisk([
      { id: 'draft', sender: 'Draft', text: draft.trim() },
    ]);
    return res.shouldEscalateToStage2 ? res : null;
  }, [draft]);

  const flaggedMessageMap = useMemo(() => {
    const map = new Map<string, string[]>();
    messages.forEach((m) => {
      const check = evaluateOnDeviceConversationRisk([
        { id: m.id, sender: m.senderName, text: m.body },
      ]);
      if (check.shouldEscalateToStage2) {
        map.set(m.id, check.axesTriggered);
      }
    });
    return map;
  }, [messages]);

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
    <div className="space-y-6">
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA]">
            Live Community Coordination Channels
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-1">
            Real-time WebSocket rooms for survivor routing, oversight verification, and legal aid.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-stone-700 dark:text-stone-300">
          <span className="inline-flex items-center gap-1.5">
            {wsConnected ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-600" />
            )}
            <span>{wsConnected ? 'Live Socket Connected' : 'Reconnecting'}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#D4AF37]">
            <Users className="w-3.5 h-3.5" />
            <span>{presence.onlineCount} active</span>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl p-4 space-y-2">
          <h2 className="text-xs font-mono uppercase tracking-wider text-stone-500 dark:text-stone-400 px-2 pb-1">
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
                className={`w-full text-left p-3 rounded-lg transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-amber-50 dark:bg-[#D4AF37]/15 border border-amber-400/50 dark:border-[#D4AF37]/40 text-stone-900 dark:text-[#F4F1EA]'
                    : 'hover:bg-stone-50 dark:hover:bg-white/[0.04] text-stone-900 dark:text-stone-200 border border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Hash className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{channel.name}</span>
                  </span>
                  {count > 0 && (
                    <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-[#10B981]">
                      {count}
                    </span>
                  )}
                </div>
                <p className="text-xs mt-1 leading-snug text-stone-500 dark:text-stone-400">
                  {channel.description}
                </p>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8 bg-white dark:bg-[#12141A] border border-stone-200 dark:border-white/10 rounded-xl flex flex-col h-[580px]">
          <div className="px-5 py-4 border-b border-stone-200 dark:border-white/10">
            <h2 className="text-base font-display font-bold text-stone-950 dark:text-[#F4F1EA] flex items-center gap-1.5">
              <Hash className="w-4 h-4 text-[#D4AF37]" />
              <span>{channelMeta.name}</span>
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{channelMeta.topic}</p>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4" data-testid="chat-message-list">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-stone-500 dark:text-stone-400">
                No messages in this channel yet. Start the coordination thread below.
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className="p-3.5 rounded-lg bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-stone-900 dark:text-[#F4F1EA]">
                      {msg.senderName} ·{' '}
                      <span className="font-normal text-stone-500 dark:text-stone-400">
                        {msg.senderRole}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono text-stone-500 dark:text-stone-400 tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString('en-ZA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <p className="text-sm text-stone-800 dark:text-stone-200 leading-relaxed">{msg.body}</p>

                  {flaggedMessageMap.has(msg.id) && (
                    <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-500/30 flex items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-300">
                      <span className="inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          On-Device Guardrail: {flaggedMessageMap.get(msg.id)!.join(' · ')}
                        </span>
                      </span>
                      {onInspectInScamShield && (
                        <button
                          type="button"
                          onClick={onInspectInScamShield}
                          className="font-semibold underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Audit in Scam Shield
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    {msg.linkedTrackingCode ? (
                      <button
                        type="button"
                        onClick={() => onLookupTrackingCode(msg.linkedTrackingCode!)}
                        className="text-xs font-mono font-semibold text-amber-700 dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        Case Ref: {msg.linkedTrackingCode}
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      onClick={() => onReactMessage(activeChannel, msg.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-[#D4AF37] px-2 py-1 rounded hover:bg-stone-200/60 dark:hover:bg-white/[0.06] cursor-pointer"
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

          <form onSubmit={handleSubmit} className="p-4 border-t border-stone-200 dark:border-white/10 space-y-2.5">
            {draftLocalCheck && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-500/35 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    On-device check flagged {draftLocalCheck.axesTriggered.join(', ')}. Never share OTPs, banking PINs, or pay release fees.
                  </span>
                </span>
              </div>
            )}
            {sendError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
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
                className="flex-1 px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
              />
              <input
                type="text"
                aria-label="Optional case tracking code"
                value={linkedCode}
                onChange={(e) => setLinkedCode(e.target.value)}
                placeholder="Ref (ANON-...)"
                maxLength={32}
                className="sm:w-36 px-3 py-2.5 text-xs font-mono bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
              />
              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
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
