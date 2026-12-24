import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  ExternalLink,
  Globe,
  Scale,
  Send,
  ShieldCheck,
} from 'lucide-react';
import type { AssistantMessage, GroundingSource } from '../types/civic';
import type { AppView } from './TopNav';

interface AssistantViewProps {
  onAskAssistant: (
    message: string,
    useWebSearch: boolean
  ) => Promise<{
    text: string;
    sources: GroundingSource[];
    suggestedView?: string;
    createdAt: string;
  }>;
  onNavigate: (view: AppView) => void;
}

const LEGAL_PROMPTS = [
  'What are my immediate rights at a SAPS Victim-Friendly Room under the Domestic Violence Act?',
  'How do I file a PAIA request for municipal procurement tender records?',
  'How does Zero-Knowledge reporting protect me under POPIA and the Protected Disclosures Act?',
  'Where do I escalate police misconduct or refusal to open a GBV docket?',
];

export function AssistantView({ onAskAssistant, onNavigate }: AssistantViewProps) {
  const [messages, setMessages] = useState<AssistantMessage[]>([
    {
      id: 'ast-welcome',
      role: 'assistant',
      text: 'Welcome to the Civic Legal Information & Navigation Desk. Ask any question about South African GBV protections (Domestic Violence Act, J88 medical access), anti-corruption oversight (PAIA, PRECCA, Protected Disclosures Act), POPIA data privacy, or how to navigate this platform.\n\nNote: Information provided here is public legal guidance and does not replace formal attorney representation.',
      suggestedView: 'report',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [draft, setDraft] = useState('');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? draft).trim();
    if (text.length < 2 || loading) return;

    const userMsg: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!promptOverride) setDraft('');
    setError(null);
    setLoading(true);

    try {
      const reply = await onAskAssistant(text, useWebSearch);
      const botMsg: AssistantMessage = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        text: reply.text,
        sources: reply.sources,
        suggestedView: reply.suggestedView,
        createdAt: reply.createdAt,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach AI Legal Information service.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/30 bg-white dark:bg-[#12141A] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-amber-700 dark:text-[#D4AF37]">
            Legal Information, Reporting Guidance &amp; Navigation
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-stone-900 dark:text-[#F4F1EA] mt-1">
            Civic Legal &amp; Rights Assistant
          </h1>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-stone-700 dark:text-stone-300">
            <input
              type="checkbox"
              checked={useWebSearch}
              onChange={(e) => setUseWebSearch(e.target.checked)}
              className="w-4 h-4 rounded accent-[#10B981]"
            />
            <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" />
            <span>Ground with Live Google Search</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] flex flex-col h-[580px]">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`p-4 rounded-xl border space-y-2.5 ${
                  msg.role === 'user'
                    ? 'ml-8 bg-amber-50/70 dark:bg-[#D4AF37]/10 border-amber-300/60 dark:border-[#D4AF37]/30'
                    : 'mr-4 bg-stone-50 dark:bg-[#090A0D] border-stone-200 dark:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-stone-500 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900 dark:text-[#D4AF37]">
                    {msg.role === 'assistant' ? (
                      <>
                        <Bot className="w-3.5 h-3.5 text-emerald-600 dark:text-[#10B981]" />
                        <span>Legal Information Desk</span>
                      </>
                    ) : (
                      <span>You</span>
                    )}
                  </span>
                  <span>
                    {new Date(msg.createdAt).toLocaleTimeString('en-ZA', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <div className="text-xs sm:text-sm text-stone-800 dark:text-stone-200 leading-relaxed whitespace-pre-line">
                  {msg.text}
                </div>

                {msg.sources && msg.sources.length > 0 && (
                  <div className="pt-2 border-t border-stone-200 dark:border-white/10 flex flex-wrap gap-2">
                    {msg.sources.map((s) => (
                      <a
                        key={s.uri}
                        href={s.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-[#10B981] hover:underline"
                      >
                        <span>{s.title}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}

                {msg.suggestedView && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate(msg.suggestedView as AppView)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      <span>Open recommended module ({msg.suggestedView})</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {error && (
            <div role="alert" className="mx-5 mb-2 p-3 rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-4 border-t border-stone-200 dark:border-white/10 flex gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask about DVA protection orders, PAIA filings, POPIA privacy, or reporting steps..."
              maxLength={1000}
              className="flex-1 px-3.5 py-2.5 text-sm bg-stone-50 dark:bg-[#090A0D] border border-stone-200 dark:border-white/15 rounded-lg text-stone-900 dark:text-[#F4F1EA]"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#D4AF37] text-[#090A0D] rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{loading ? 'Analyzing...' : 'Ask'}</span>
            </button>
          </form>
        </div>

        <aside className="lg:col-span-4 space-y-5">
          <div className="rounded-xl border border-stone-200 dark:border-[#D4AF37]/25 bg-white dark:bg-[#12141A] p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-stone-900 dark:text-[#D4AF37] flex items-center gap-2">
              <Scale className="w-4 h-4" />
              <span>Quick Legal &amp; Reporting Questions</span>
            </h2>
            <div className="space-y-2">
              {LEGAL_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleSend(q)}
                  className="w-full text-left p-2.5 rounded-lg border border-stone-200 dark:border-white/10 hover:border-[#D4AF37]/50 text-xs text-stone-700 dark:text-stone-300 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-white/10 bg-white dark:bg-[#12141A] p-5 space-y-3 text-xs text-stone-600 dark:text-stone-300">
            <div className="flex items-center gap-2 font-semibold text-stone-900 dark:text-[#F4F1EA]">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#10B981]" />
              <span>Direct Platform Routing</span>
            </div>
            <p className="leading-relaxed">
              Need immediate crisis intervention? Call <span className="font-mono font-semibold text-[#D4AF37]">0800 428 428</span>, SAPS <span className="font-mono font-semibold">10111</span>, or the platform reporting line <span className="font-mono font-semibold text-[#D4AF37]">066 377 7844</span>.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('report')}
                className="px-3 py-1.5 rounded bg-emerald-700 dark:bg-[#10B981] text-white dark:text-[#090A0D] font-semibold cursor-pointer"
              >
                Zero-Knowledge Intake
              </button>
              <button
                type="button"
                onClick={() => onNavigate('evidence')}
                className="px-3 py-1.5 rounded border border-stone-300 dark:border-white/15 font-semibold cursor-pointer"
              >
                Evidence Centre
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
