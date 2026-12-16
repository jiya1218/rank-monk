// Scheduled posts live on the server, which sends them when they are due.
// Posts sent with Publish Now are only listed in this browser.

export type SocialPlatform = 'instagram' | 'facebook' | 'linkedin' | 'twitter';

export interface SocialPost {
  id: string;
  platforms: SocialPlatform[];
  text: string;
  imageUrl?: string;
  status: 'Scheduled' | 'Publishing' | 'Published' | 'Failed';
  /** ISO time; set on posts that went through the scheduler */
  scheduledAt?: string;
  publishedDate?: string;
  error?: string;
}

type Draft = Pick<SocialPost, 'platforms' | 'text' | 'imageUrl'>;

const historyKey = (email?: string) => `rankmonk_social_queue_${email || 'default'}`;

const readList = (key: string): any[] => {
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const findAccount = (email: string | undefined, platform: SocialPlatform) =>
  readList(`rankmonk_social_accounts_${email || 'default'}`).find((a) => a.platform === platform);

export const formatPostTime = (date: Date) =>
  date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Posts sent with Publish Now. Entries left by older browser-only schedulers are skipped. */
export const readHistory = (email?: string): SocialPost[] =>
  readList(historyKey(email))
    .filter((p) => !p.status || p.status === 'Published')
    .map((p) => ({ ...p, status: 'Published', publishedDate: p.publishedDate || p.scheduledDate }));

export const addToHistory = (email: string | undefined, post: SocialPost) =>
  localStorage.setItem(historyKey(email), JSON.stringify([post, ...readHistory(email)]));

export const removeFromHistory = (email: string | undefined, id: string) =>
  localStorage.setItem(historyKey(email), JSON.stringify(readHistory(email).filter((p) => p.id !== id)));

/** Sends a post to each platform and reports which ones really accepted it. */
export async function publishPost(
  email: string | undefined,
  post: Draft
): Promise<{ publishedTo: SocialPlatform[]; errors: string[] }> {
  const publishedTo: SocialPlatform[] = [];
  const errors: string[] = [];

  for (const platform of post.platforms) {
    const account = findAccount(email, platform);
    if (!account?.pageAccessToken) {
      errors.push(`${platform}: account not connected`);
      continue;
    }
    try {
      const res = await fetch('/api/social/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform,
          accountId: account.id,
          accessToken: account.pageAccessToken,
          message: post.text,
          // Networks fetch the image themselves, so they need the full address
          imageUrl: post.imageUrl ? new URL(post.imageUrl, window.location.origin).href : undefined
        })
      });
      const json = await res.json();
      if (json.success && !json.simulated) publishedTo.push(platform);
      else errors.push(`${platform}: ${json.error || 'not sent'}`);
    } catch (err) {
      errors.push(`${platform}: ${(err as Error).message}`);
    }
  }

  return { publishedTo, errors };
}

async function callSchedule(path: string, init: RequestInit = {}) {
  const res = await fetch(`/api/social/schedule${path}`, init);
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error || 'The schedule could not be reached. Please try again.');
  return json;
}

const STATUS = { scheduled: 'Scheduled', publishing: 'Publishing', published: 'Published', failed: 'Failed' } as const;

export async function listScheduled(): Promise<SocialPost[]> {
  const { posts } = await callSchedule('');
  return posts.map((p: any) => ({
    id: p.id,
    platforms: p.platforms,
    text: p.content,
    imageUrl: p.image_url || undefined,
    status: STATUS[p.status as keyof typeof STATUS],
    scheduledAt: p.scheduled_at,
    publishedDate: p.status === 'published' ? formatPostTime(new Date(p.attempted_at)) : undefined,
    error: p.error || undefined
  }));
}

/** Instagram only takes JPEG, and uploads must stay small, so every image is converted here. */
async function toJpeg(url: string): Promise<Blob> {
  const bitmap = await createImageBitmap(await (await fetch(url)).blob());
  const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be read.'))), 'image/jpeg', 0.9)
  );
}

export async function schedulePost(email: string | undefined, post: Draft, when: Date): Promise<void> {
  const form = new FormData();
  let imageUrl: string | undefined;
  if (post.imageUrl) {
    try {
      form.set('image', await toJpeg(post.imageUrl), 'post.jpg');
    } catch {
      // Some image hosts block reading from a page; the networks can still fetch a public address
      if (!post.imageUrl.startsWith('https://')) throw new Error('The image could not be read. Choose another one.');
      imageUrl = post.imageUrl;
    }
  }
  form.set(
    'post',
    JSON.stringify({
      content: post.text,
      scheduledAt: when.toISOString(),
      imageUrl,
      accounts: post.platforms.map((platform) => {
        const account = findAccount(email, platform);
        return { platform, id: account?.id, token: account?.pageAccessToken };
      })
    })
  );
  await callSchedule('', { method: 'POST', body: form });
}

/** Cancels a waiting post or clears a finished one; returns what it was. */
export const removeScheduled = async (id: string): Promise<'scheduled' | 'published' | 'failed'> =>
  (await callSchedule(`?id=${encodeURIComponent(id)}`, { method: 'DELETE' })).status;
