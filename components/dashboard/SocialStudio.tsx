'use client';

import React, { useState, useEffect } from 'react';
import {
  Share2,
  Clock,
  Sparkles,
  Image as ImageIcon,
  Send,
  CheckCircle2,
  AlertCircle,
  Trash2,
  ExternalLink,
  ChevronRight,
  Layers,
  RefreshCw,
  Plus,
  X,
  BookOpen
} from 'lucide-react';
import { UniversalZoomModal } from '@/components/ui/UniversalZoomModal';
import {
  addToHistory,
  formatPostTime,
  listScheduled,
  publishPost,
  readHistory,
  removeFromHistory,
  removeScheduled,
  schedulePost,
  type SocialPost
} from '@/lib/socialQueue';

/** Local time in the format a datetime-local input expects */
const toInputValue = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

const tomorrowAtTen = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toInputValue(d);
};

const Instagram = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5"/>
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>
  </svg>
);

const Facebook = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
  </svg>
);

const Linkedin = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/>
    <rect width="4" height="12" x="2" y="9"/>
    <circle cx="4" cy="4" r="2"/>
  </svg>
);

const Twitter = ({ className = "w-5 h-5" }: { className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
  </svg>
);

interface SocialAccount {
  platform: 'instagram' | 'facebook' | 'linkedin' | 'twitter';
  id: string;
  name: string;
  username?: string;
  profilePictureUrl?: string;
  followersCount?: number;
  pageAccessToken?: string;
  connectedAt: string;
}

interface SocialStudioProps {
  project: any;
  user: any;
  mediaAssets?: any[];
  /** Post handed over from Media Studio */
  initialDraft?: { text: string; imageUrl: string } | null;
  onNavigateToIntegrations?: () => void;
}

export function SocialStudio({ project, user, mediaAssets = [], initialDraft, onNavigateToIntegrations }: SocialStudioProps) {
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [selectedPlatforms, setSelectedPlatforms] = useState<('instagram' | 'facebook' | 'linkedin' | 'twitter')[]>(['instagram']);
  const [postText, setPostText] = useState(initialDraft?.text || '');
  const [selectedMediaUrl, setSelectedMediaUrl] = useState(initialDraft?.imageUrl || '');
  const [previewPlatform, setPreviewPlatform] = useState<'instagram' | 'facebook' | 'linkedin' | 'twitter'>('instagram');
  const [scheduled, setScheduled] = useState<SocialPost[]>([]);
  const [history, setHistory] = useState<SocialPost[]>([]);
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduledDateTime, setScheduledDateTime] = useState(tomorrowAtTen);
  const [isPublishing, setIsPublishing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [zoomImage, setZoomImage] = useState<string | null>(null);

  const brandName = project?.name || 'Your Brand';
  const domain = project?.domain || 'company.com';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const loadScheduled = () =>
    listScheduled()
      .then(setScheduled)
      .catch((err) => console.error('Scheduled posts could not be loaded:', err));
  const posts = [...scheduled, ...history];

  // 1. Load Connected Social Accounts & Posts
  useEffect(() => {
    const savedAccounts = localStorage.getItem(`rankmonk_social_accounts_${user?.email || 'default'}`);
    if (savedAccounts) {
      try { setAccounts(JSON.parse(savedAccounts)); } catch (e) {}
    }

    setHistory(readHistory(user?.email));
    loadScheduled();
    const interval = setInterval(loadScheduled, 30000);
    return () => clearInterval(interval);
  }, [user?.email]);

  // 2. Listen for Meta OAuth Popup Callback Messages
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'RANKMONK_META_CONNECTED') {
        const incomingAccounts = event.data.accounts || [];
        if (incomingAccounts.length > 0) {
          const formatted: SocialAccount[] = incomingAccounts.map((acc: any) => ({
            platform: acc.platform,
            id: acc.id,
            name: acc.name || (acc.username ? `@${acc.username}` : 'Meta Account'),
            username: acc.username,
            profilePictureUrl: acc.profilePictureUrl,
            followersCount: acc.followersCount,
            pageAccessToken: acc.pageAccessToken,
            connectedAt: new Date().toISOString()
          }));

          setAccounts(prev => {
            const merged = [...prev.filter(a => a.platform !== 'instagram' && a.platform !== 'facebook'), ...formatted];
            localStorage.setItem(`rankmonk_social_accounts_${user?.email || 'default'}`, JSON.stringify(merged));
            return merged;
          });

          showToast('✓ Successfully linked your official Instagram & Facebook accounts!');
        } else {
          showToast('Meta authorized. No business pages detected. Make sure your Instagram is a Professional Account.');
        }
      }
    };

    const handleFocus = () => {
      try {
        const temp = localStorage.getItem('rankmonk_meta_temp_connection');
        if (temp) {
          const parsed = JSON.parse(temp);
          localStorage.removeItem('rankmonk_meta_temp_connection');
          if (parsed && parsed.accounts && parsed.accounts.length > 0) {
            handleMessage({ data: parsed } as MessageEvent);
          }
        }
      } catch (e) {}
    };

    window.addEventListener('message', handleMessage);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user?.email]);

  // Handle Opening Meta 1-Click OAuth Popup
  const handleConnectMeta = () => {
    const width = 650;
    const height = 750;
    const left = window.screen.width / 2 - width / 2;
    const top = window.screen.height / 2 - height / 2;

    window.open(
      '/api/social/connect/meta',
      'MetaOAuth',
      `width=${width},height=${height},top=${top},left=${left},toolbar=no,menubar=no`
    );
  };

  // Handle Disconnect
  const handleDisconnect = (platform: string) => {
    const updated = accounts.filter(a => a.platform !== platform);
    setAccounts(updated);
    localStorage.setItem(`rankmonk_social_accounts_${user?.email || 'default'}`, JSON.stringify(updated));
    showToast(`Disconnected ${platform} account.`);
  };

  // Toggle platform selection in composer
  const togglePlatform = (p: 'instagram' | 'facebook' | 'linkedin' | 'twitter') => {
    if (selectedPlatforms.includes(p)) {
      if (selectedPlatforms.length > 1) {
        setSelectedPlatforms(selectedPlatforms.filter(item => item !== p));
      }
    } else {
      setSelectedPlatforms([...selectedPlatforms, p]);
    }
    setPreviewPlatform(p);
  };

  // AI Brand Voice Caption Generator
  const handleGenerateAiCaption = () => {
    const generated = `🔥 Modern organic growth isn't about chasing algorithms—it's about building verified authority.

At ${brandName}, we're calibrating continuous AEO & SEO velocity across all search platforms.

✅ Autonomous 1-click remedies
✅ High-trust citations in ChatGPT, Gemini & Claude
✅ Consistent multi-channel presence

What’s your primary organic focus this quarter? Let us know in the comments below! 👇

#${brandName.replace(/\s+/g, '')} #OrganicGrowth #DigitalStrategy #BrandAuthority #2026Launch`;
    setPostText(generated);
    showToast('✨ Caption generated in your verified brand voice!');
  };

  // Real Publish Now Handler
  const handlePublishNow = async () => {
    if (!postText.trim() && !selectedMediaUrl) {
      alert('Please enter caption text or attach media to publish.');
      return;
    }

    setIsPublishing(true);

    try {
      const { publishedTo, errors } = await publishPost(user?.email, {
        platforms: selectedPlatforms,
        text: postText,
        imageUrl: selectedMediaUrl
      });

      if (publishedTo.length === 0) {
        showToast(`Not published. ${errors.join('; ')}`);
        return;
      }

      addToHistory(user?.email, {
        id: `post_${Date.now()}`,
        platforms: publishedTo,
        text: postText,
        imageUrl: selectedMediaUrl,
        status: 'Published',
        publishedDate: formatPostTime(new Date()),
        error: errors.length > 0 ? `Not sent to ${errors.join('; ')}` : undefined
      });
      setHistory(readHistory(user?.email));
      setPostText('');
      setSelectedMediaUrl('');

      showToast(`🎉 Post published live to ${publishedTo.length} connected channel(s)!`);
    } catch (err) {
      alert('Publishing notice: ' + (err as Error).message);
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSchedulePost = async () => {
    if (!postText.trim() && !selectedMediaUrl) {
      showToast('Write a caption or attach an image first.');
      return;
    }
    const when = new Date(scheduledDateTime);
    if (isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      showToast('Pick a time in the future.');
      return;
    }
    const notConnected = selectedPlatforms.filter(p => !accounts.find(a => a.platform === p)?.pageAccessToken);
    if (notConnected.length > 0) {
      showToast(`Not scheduled. Connect first: ${notConnected.join(', ')}.`);
      return;
    }
    if (selectedPlatforms.includes('instagram') && !selectedMediaUrl) {
      showToast('Instagram posts need an image.');
      return;
    }

    setIsScheduling(true);
    try {
      await schedulePost(user?.email, { platforms: selectedPlatforms, text: postText, imageUrl: selectedMediaUrl }, when);
      setPostText('');
      setSelectedMediaUrl('');
      showToast(`✓ Scheduled for ${formatPostTime(when)}.`);
      await loadScheduled();
    } catch (err) {
      showToast(`Not scheduled. ${(err as Error).message}`);
    } finally {
      setIsScheduling(false);
    }
  };

  const handleRemovePost = async (post: SocialPost) => {
    if (!post.scheduledAt) {
      removeFromHistory(user?.email, post.id);
      setHistory(readHistory(user?.email));
      showToast('Removed from this list. The live post is unchanged.');
      return;
    }
    try {
      const was = await removeScheduled(post.id);
      showToast(was === 'scheduled' ? 'Scheduled post cancelled.' : 'Removed from this list. Anything already live is unchanged.');
    } catch (err) {
      showToast((err as Error).message);
    }
    await loadScheduled();
  };

  const igAccount = accounts.find(a => a.platform === 'instagram');
  const fbAccount = accounts.find(a => a.platform === 'facebook');
  const liAccount = accounts.find(a => a.platform === 'linkedin');
  const twAccount = accounts.find(a => a.platform === 'twitter');

  return (
    <div className="space-y-8 animate-fade-in max-w-6xl pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#2b1b12] text-[#fffcf7] px-4 py-3 rounded-2xl shadow-2xl border border-[#d8c09e] text-xs font-semibold flex items-center gap-2 animate-bounce">
          <Sparkles className="w-4 h-4 text-[#c5a059]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="font-editorial text-3xl font-bold text-[#2b1b12]">Social Media Command Center</h1>
          <p className="text-xs text-[#6f5a4c]">1-Click official OAuth connection, scheduling and direct publishing for {brandName}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleConnectMeta}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer"
          >
            <Instagram className="w-3.5 h-3.5" />
            <span>Connect Instagram & Facebook</span>
          </button>
        </div>
      </div>

      {/* Pre-flight Rule Book Notice */}
      <div className="bg-[#fbf8f3] border border-[#d6be96] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm">
        <div className="flex items-center gap-2.5 text-[#2b1b12]">
          <BookOpen className="w-4 h-4 text-[#c5a059] shrink-0" />
          <span>
            <strong>Official Integration Rules:</strong> Instagram must be a <strong>Professional Account (Business or Creator)</strong> and linked to your <strong>Facebook Page</strong>.
          </span>
        </div>
        {onNavigateToIntegrations && (
          <button
            onClick={onNavigateToIntegrations}
            className="text-[11px] font-bold text-[#8c6b2d] hover:text-[#2b1b12] underline flex items-center gap-1 cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <span>View Rule Book & Integrations Hub</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 1. ACCOUNTS CONNECTION BAR (4 Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Instagram Card */}
        <div className="bg-white border border-[#e4d6c6] rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 flex items-center justify-center text-white shadow-sm">
                <Instagram className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#2b1b12]">Instagram</h4>
                <p className="text-[10px] text-[#6f5a4c]">Professional Account</p>
              </div>
            </div>
            {igAccount ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-300" />
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100">
            {igAccount ? (
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#2b1b12] truncate">@{igAccount.username || igAccount.name}</div>
                  <div className="text-[10px] text-emerald-600 font-semibold">● Connected & Live</div>
                </div>
                <button
                  onClick={() => handleDisconnect('instagram')}
                  className="text-[10px] text-slate-400 hover:text-red-500 font-semibold ml-2 cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={handleConnectMeta}
                className="w-full py-2 bg-[#f8f3ec] hover:bg-[#f1e8dc] border border-[#e4d6c6] text-[#2b1b12] rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Connect Instagram →
              </button>
            )}
          </div>
        </div>

        {/* Facebook Page Card */}
        <div className="bg-white border border-[#e4d6c6] rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm">
                <Facebook className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#2b1b12]">Facebook Page</h4>
                <p className="text-[10px] text-[#6f5a4c]">Brand Community</p>
              </div>
            </div>
            {fbAccount ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-300" />
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100">
            {fbAccount ? (
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#2b1b12] truncate">{fbAccount.name}</div>
                  <div className="text-[10px] text-emerald-600 font-semibold">● Connected & Live</div>
                </div>
                <button
                  onClick={() => handleDisconnect('facebook')}
                  className="text-[10px] text-slate-400 hover:text-red-500 font-semibold ml-2 cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={handleConnectMeta}
                className="w-full py-2 bg-[#f8f3ec] hover:bg-[#f1e8dc] border border-[#e4d6c6] text-[#2b1b12] rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Connect Page →
              </button>
            )}
          </div>
        </div>

        {/* LinkedIn Card */}
        <div className="bg-white border border-[#e4d6c6] rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#0077b5] flex items-center justify-center text-white shadow-sm">
                <Linkedin className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#2b1b12]">LinkedIn</h4>
                <p className="text-[10px] text-[#6f5a4c]">Company & Profile</p>
              </div>
            </div>
            {liAccount ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-300" />
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100">
            {liAccount ? (
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#2b1b12] truncate">{liAccount.name}</div>
                  <div className="text-[10px] text-emerald-600 font-semibold">● Connected</div>
                </div>
                <button
                  onClick={() => handleDisconnect('linkedin')}
                  className="text-[10px] text-slate-400 hover:text-red-500 font-semibold ml-2 cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  if (onNavigateToIntegrations) onNavigateToIntegrations();
                  showToast('Enter your official LinkedIn Access Token in the Integrations Workspace');
                }}
                className="w-full py-2 bg-[#0077b5] hover:bg-[#005f93] text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                Connect LinkedIn API →
              </button>
            )}
          </div>
        </div>

        {/* X (Twitter) Card */}
        <div className="bg-white border border-[#e4d6c6] rounded-2xl p-4 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-black flex items-center justify-center text-white shadow-sm">
                <Twitter className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-[#2b1b12]">X (Twitter)</h4>
                <p className="text-[10px] text-[#6f5a4c]">Real-Time Feed</p>
              </div>
            </div>
            {twAccount ? (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            ) : (
              <span className="w-2 h-2 rounded-full bg-slate-300" />
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-100">
            {twAccount ? (
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#2b1b12] truncate">@{twAccount.username || twAccount.name}</div>
                  <div className="text-[10px] text-emerald-600 font-semibold">● Connected</div>
                </div>
                <button
                  onClick={() => handleDisconnect('twitter')}
                  className="text-[10px] text-slate-400 hover:text-red-500 font-semibold ml-2 cursor-pointer"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  if (onNavigateToIntegrations) onNavigateToIntegrations();
                  showToast('Enter your official X (Twitter) Developer Keys in the Integrations Workspace');
                }}
                className="w-full py-2 bg-black hover:bg-neutral-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                Connect X API Keys →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. MAIN COMPOSER & LIVE REALISTIC PREVIEW (2-Column Layout) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Composer (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-[#e4d6c6] rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex justify-between items-center pb-4 border-b border-slate-100">
            <h3 className="font-bold text-sm text-[#2b1b12] flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#c5a059]" />
              Publish to Channels
            </h3>

            {/* Target Channel Selector Pills */}
            <div className="flex gap-1.5 bg-[#f8f3ec] p-1 rounded-xl">
              {[
                { id: 'instagram' as const, label: 'Instagram', icon: Instagram },
                { id: 'facebook' as const, label: 'Facebook', icon: Facebook },
                { id: 'linkedin' as const, label: 'LinkedIn', icon: Linkedin },
                { id: 'twitter' as const, label: 'X', icon: Twitter },
              ].map(item => {
                const isSelected = selectedPlatforms.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => togglePlatform(item.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#2b1b12] text-[#fffcf7] shadow-sm'
                        : 'text-[#6f5a4c] hover:bg-[#f1e8dc]'
                    }`}
                  >
                    <item.icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Caption Textarea */}
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label className="text-[11px] font-bold text-[#6f5a4c] uppercase tracking-wider">
                Post Caption & Hashtags
              </label>
              <button
                type="button"
                onClick={handleGenerateAiCaption}
                className="flex items-center gap-1.5 text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 px-3 py-1 rounded-lg border border-purple-200 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3 h-3 text-purple-600" />
                <span>✨ AI Brand Voice</span>
              </button>
            </div>

            <textarea
              rows={6}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder={`Write your post or click "✨ AI Brand Voice". Rank Monk will format and optimize for ${selectedPlatforms.join(', ')}...`}
              className="w-full p-4 bg-[#f8f3ec] border border-[#e4d6c6] rounded-2xl text-xs text-[#2b1b12] focus:outline-none focus:border-[#c5a059] leading-relaxed resize-none"
            />

            <div className="flex justify-between text-[11px] text-[#6f5a4c] px-1 font-semibold">
              <span>{postText.length} characters</span>
              <span>
                {selectedPlatforms.includes('twitter') && `${280 - postText.length} chars left for X`}
              </span>
            </div>
          </div>

          {/* Media Attachment Selector */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[#6f5a4c] uppercase tracking-wider block">
              Media Attachment (Required for Instagram)
            </label>

            {selectedMediaUrl ? (
              <div className="relative rounded-2xl overflow-hidden border border-[#e4d6c6] bg-[#f8f3ec] p-2 flex items-center justify-between">
                <div
                  onClick={() => setZoomImage(selectedMediaUrl)}
                  className="flex items-center gap-3 cursor-zoom-in group"
                  title="Click to Zoom In & Inspect Full HD"
                >
                  <img
                    src={selectedMediaUrl}
                    alt="Attached"
                    className="w-14 h-14 rounded-xl object-cover border border-[#e4d6c6] group-hover:scale-105 transition-transform"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-[#2b1b12] block">Visual Attached 🔍</span>
                    <span className="text-[10px] text-[#6f5a4c] truncate max-w-xs block">Click to inspect Full HD</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMediaUrl('')}
                  className="p-2 hover:bg-[#e4d6c6] rounded-lg text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMediaPickerOpen(true)}
                  className="p-3 border border-dashed border-[#c5a059] bg-[#f8f3ec]/60 hover:bg-[#f1e8dc] rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-[#2b1b12] transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-[#c5a059]" />
                  <span>Choose from Media Studio</span>
                </button>

                <label className="p-3 border border-dashed border-[#e4d6c6] hover:bg-[#f8f3ec] rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-[#6f5a4c] transition-colors cursor-pointer">
                  <Plus className="w-4 h-4" />
                  <span>Upload from Computer</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const url = URL.createObjectURL(file);
                        setSelectedMediaUrl(url);
                      }
                    }}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Action Footer: Schedule & Publish Now */}
          <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-3">
            <label className="flex items-center gap-2 w-full sm:w-auto">
              <Clock className="w-4 h-4 text-[#8a5b13] shrink-0" aria-hidden="true" />
              <span className="sr-only">Schedule date and time</span>
              <input
                type="datetime-local"
                value={scheduledDateTime}
                min={toInputValue(new Date())}
                onChange={(e) => setScheduledDateTime(e.target.value)}
                className="w-full p-2 bg-[#f8f3ec] border border-[#e4d6c6] rounded-xl text-xs font-semibold text-[#2b1b12] focus:outline-none focus:border-[#c5a059] cursor-pointer"
              />
            </label>
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleSchedulePost}
                disabled={isScheduling}
                className="flex-1 sm:flex-none px-4 py-2.5 bg-[#f8f3ec] hover:bg-[#f1e8dc] border border-[#e4d6c6] text-[#2b1b12] rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                {isScheduling ? 'Scheduling...' : 'Schedule'}
              </button>
              <button
                type="button"
                onClick={handlePublishNow}
                disabled={isPublishing}
                className="flex-1 sm:flex-none px-6 py-2.5 bg-[#2b1b12] hover:bg-[#3b2519] text-[#fffcf7] rounded-xl text-xs font-bold shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isPublishing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Publishing Live...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Publish Now ✦</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Realistic Live Smartphone Preview (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-bold text-[#6f5a4c] uppercase tracking-wider">
              Live Feed Preview ({previewPlatform})
            </span>
            <div className="flex gap-1">
              {(['instagram', 'facebook', 'linkedin', 'twitter'] as const).map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreviewPlatform(p)}
                  className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    previewPlatform === p ? 'bg-[#2b1b12] text-white' : 'text-slate-400 hover:bg-[#f1e8dc]'
                  }`}
                  title={`Preview ${p}`}
                >
                  {p === 'instagram' && <Instagram className="w-3.5 h-3.5" />}
                  {p === 'facebook' && <Facebook className="w-3.5 h-3.5" />}
                  {p === 'linkedin' && <Linkedin className="w-3.5 h-3.5" />}
                  {p === 'twitter' && <Twitter className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
          </div>

          {/* Instagram Realistic Post Card */}
          {previewPlatform === 'instagram' && (
            <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-md max-w-sm mx-auto font-sans">
              {/* Instagram Header */}
              <div className="p-3 flex items-center justify-between border-b border-slate-50">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 p-0.5">
                    <img
                      src={project?.faviconUrl || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
                      alt="Brand"
                      className="w-full h-full rounded-full bg-white object-contain"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 leading-tight">
                      {igAccount?.username || brandName.toLowerCase().replace(/\s+/g, '_')}
                    </div>
                    <div className="text-[9px] text-slate-500">Sponsored • India</div>
                  </div>
                </div>
                <span className="text-slate-400 font-bold">•••</span>
              </div>

              {/* Instagram Image */}
              <div
                onClick={() => selectedMediaUrl && setZoomImage(selectedMediaUrl)}
                className={`aspect-square bg-slate-950 flex items-center justify-center overflow-hidden ${
                  selectedMediaUrl ? 'cursor-zoom-in group relative' : ''
                }`}
                title={selectedMediaUrl ? "Click to Zoom In & Inspect Full HD" : undefined}
              >
                {selectedMediaUrl ? (
                  <>
                    <img src={selectedMediaUrl} alt="Post" className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform" />
                    <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] opacity-0 group-hover:opacity-100 transition-opacity">
                      🔍 Zoom
                    </div>
                  </>
                ) : (
                  <div className="text-center p-6 text-slate-400 space-y-2">
                    <ImageIcon className="w-10 h-10 mx-auto text-slate-600" />
                    <p className="text-xs">Attach an image to preview on Instagram</p>
                  </div>
                )}
              </div>

              {/* Instagram Actions */}
              <div className="p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-700">
                  <div className="flex items-center gap-3 text-lg">
                    <span>❤️</span>
                    <span>💬</span>
                    <span>↗️</span>
                  </div>
                  <span>🔖</span>
                </div>
                <div className="font-bold text-slate-900 text-[11px]">Liked by 1,428 people</div>
                <div className="text-slate-800 text-xs leading-relaxed whitespace-pre-wrap">
                  <strong className="text-slate-900 mr-1.5">
                    {igAccount?.username || brandName.toLowerCase().replace(/\s+/g, '_')}
                  </strong>
                  {postText || 'Your compelling marketing caption and brand hashtags will appear here...'}
                </div>
              </div>
            </div>
          )}

          {/* LinkedIn Realistic Post Card */}
          {previewPlatform === 'linkedin' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-w-sm mx-auto space-y-3 font-sans">
              <div className="flex items-center gap-2.5">
                <img
                  src={project?.faviconUrl || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
                  alt="Brand"
                  className="w-10 h-10 rounded-lg object-contain border border-slate-200"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">{brandName}</div>
                  <div className="text-[10px] text-slate-500">{project?.industry || 'Technology'} • Just now 🌐</div>
                </div>
              </div>
              <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {postText || 'Your executive LinkedIn post and industry insight will display here...'}
              </div>
              {selectedMediaUrl && (
                <div
                  onClick={() => setZoomImage(selectedMediaUrl)}
                  className="rounded-xl overflow-hidden border border-slate-200 cursor-zoom-in group relative"
                  title="Click to Zoom In & Inspect Full HD"
                >
                  <img src={selectedMediaUrl} alt="Visual" className="w-full h-48 object-cover group-hover:scale-[1.02] transition-transform" />
                  <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] opacity-0 group-hover:opacity-100 transition-opacity">
                    🔍 Zoom
                  </div>
                </div>
              )}
            </div>
          )}

          {/* X / Twitter Realistic Card */}
          {previewPlatform === 'twitter' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-w-sm mx-auto space-y-2.5 font-sans">
              <div className="flex items-center gap-2.5">
                <img
                  src={project?.faviconUrl || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
                  alt="Brand"
                  className="w-9 h-9 rounded-full object-contain border border-slate-200"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1">
                    <span>{brandName}</span>
                    <span className="text-[10px] text-blue-500">✓</span>
                  </div>
                  <div className="text-[10px] text-slate-500">@{brandName.toLowerCase().replace(/\s+/g, '')}</div>
                </div>
              </div>
              <div className="text-xs text-slate-900 whitespace-pre-wrap leading-relaxed">
                {postText || 'Your high-velocity X post will display here...'}
              </div>
              {selectedMediaUrl && (
                <div
                  onClick={() => setZoomImage(selectedMediaUrl)}
                  className="rounded-2xl overflow-hidden border border-slate-200 cursor-zoom-in group relative"
                  title="Click to Zoom In & Inspect Full HD"
                >
                  <img src={selectedMediaUrl} alt="Media" className="w-full h-44 object-cover group-hover:scale-[1.02] transition-transform" />
                  <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] opacity-0 group-hover:opacity-100 transition-opacity">
                    🔍 Zoom
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Facebook Post Card */}
          {previewPlatform === 'facebook' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-w-sm mx-auto space-y-2.5 font-sans">
              <div className="flex items-center gap-2.5">
                <img
                  src={project?.faviconUrl || `https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
                  alt="Brand"
                  className="w-10 h-10 rounded-full object-contain border border-slate-200"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">{fbAccount?.name || brandName}</div>
                  <div className="text-[10px] text-slate-500">Just now • 🌐</div>
                </div>
              </div>
              <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {postText || 'Your Facebook Page update will appear here...'}
              </div>
              {selectedMediaUrl && (
                <div
                  onClick={() => setZoomImage(selectedMediaUrl)}
                  className="rounded-xl overflow-hidden border border-slate-200 cursor-zoom-in group relative"
                  title="Click to Zoom In & Inspect Full HD"
                >
                  <img src={selectedMediaUrl} alt="Visual" className="w-full h-48 object-cover group-hover:scale-[1.02] transition-transform" />
                  <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] opacity-0 group-hover:opacity-100 transition-opacity">
                    🔍 Zoom
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. SCHEDULED & PUBLISHED POSTS */}
      <div className="bg-white border border-[#e4d6c6] rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex justify-between items-center pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-editorial text-lg font-bold text-[#2b1b12]">Scheduled & Published Posts</h3>
            <p className="text-xs text-[#6f5a4c]">Scheduled posts go out by themselves, even when Rank Monk is closed.</p>
          </div>
          <span className="text-xs font-bold text-[#7a5242] bg-[#f8f3ec] px-3 py-1 rounded-full border border-[#e4d6c6]">
            {posts.filter(p => p.status === 'Scheduled').length} Scheduled
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {posts.map(post => (
            <div key={post.id} className="py-4 flex flex-col sm:flex-row justify-between sm:items-center gap-3 hover:bg-[#f8f3ec]/50 px-2 rounded-xl transition-colors">
              <div className="flex items-start gap-3.5">
                {post.imageUrl ? (
                  <img
                    src={post.imageUrl}
                    alt="Post"
                    className="w-14 h-14 rounded-xl object-cover shrink-0 border border-[#e4d6c6]"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-[#f8f3ec] border border-[#e4d6c6] flex items-center justify-center shrink-0 text-slate-400">
                    <Share2 className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {post.platforms.map(p => (
                      <span key={p} className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#f1e8dc] text-[#7a5242]">
                        {p}
                      </span>
                    ))}
                    <span className="text-[11px] text-[#6f5a4c] font-semibold">{post.publishedDate || (post.scheduledAt && formatPostTime(new Date(post.scheduledAt)))}</span>
                  </div>
                  <p className="text-xs text-[#2b1b12] line-clamp-2 max-w-xl font-medium">{post.text}</p>
                  {post.error && <p className="text-[11px] text-red-700 mt-1">{post.error}</p>}
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <span className={`px-2.5 py-1 rounded text-[10px] font-bold border ${
                  post.status === 'Published'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : post.status === 'Failed'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  {post.status}
                </span>
                <button
                  onClick={() => handleRemovePost(post)}
                  disabled={post.status === 'Publishing'}
                  className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                  title={post.status === 'Scheduled' ? 'Cancel post' : 'Remove from list'}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Media Studio Picker Modal */}
      {mediaPickerOpen && (
        <div className="fixed inset-0 z-50 bg-[#2b1b12]/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-[#e4d6c6] rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 animate-scale-in">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-editorial text-lg font-bold text-[#2b1b12]">Select Generated Media</h3>
              <button onClick={() => setMediaPickerOpen(false)} className="text-xs font-bold text-slate-400 hover:text-slate-800">
                ✕ Close
              </button>
            </div>

            {mediaAssets.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#6f5a4c]">
                No media assets generated yet. Visit <strong>Media Studio</strong> to create branded visual posts!
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 max-h-80 overflow-y-auto p-1">
                {mediaAssets.map(asset => (
                  <div
                    key={asset.id}
                    onClick={() => {
                      setSelectedMediaUrl(asset.url);
                      setMediaPickerOpen(false);
                      showToast('Visual attached to composer!');
                    }}
                    className="border border-[#e4d6c6] rounded-xl overflow-hidden hover:border-[#c5a059] cursor-pointer transition-all hover:scale-105"
                  >
                    <img src={asset.url} alt="Asset" className="w-full aspect-square object-cover" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Universal Asset Inspection & HD Zoom Lightbox */}
      <UniversalZoomModal
        isOpen={Boolean(zoomImage)}
        onClose={() => setZoomImage(null)}
        imageUrl={zoomImage}
        title={`${brandName} Social Visual Preview`}
        subtitle="1080p High-Resolution Post Asset"
      />
    </div>
  );
}
