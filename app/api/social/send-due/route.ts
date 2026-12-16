import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { publishToPlatform } from '@/lib/socialPublish';
import { getSupabaseAdmin } from '@/lib/supabase';

// Called every minute by the database (see supabase_social_scheduler.sql)
export const maxDuration = 60;

const TABLE = 'scheduled_social_posts';
const BATCH = 10;
const MINUTE = 60 * 1000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

const isAuthorized = (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
};

async function sendPost(db: ReturnType<typeof getSupabaseAdmin>, id: string): Promise<string> {
  // Claim it: only one run can move a post out of "scheduled", so it is never sent twice
  const { data, error } = await db
    .from(TABLE)
    .update({ status: 'publishing', attempted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'scheduled')
    .select('content, image_url, accounts');
  if (error) throw new Error(error.message);
  const post = data?.[0];
  if (!post) return 'skipped';

  const publishedTo: string[] = [];
  const errors: string[] = [];
  for (const account of post.accounts) {
    try {
      const result = await publishToPlatform({
        platform: account.platform,
        accountId: account.id,
        accessToken: account.token,
        message: post.content,
        imageUrl: post.image_url || undefined
      });
      if (result.simulated) errors.push(`${account.platform}: account not connected`);
      else publishedTo.push(account.platform);
    } catch (err) {
      errors.push(`${account.platform}: ${(err as Error).message}`);
    }
  }

  const status = publishedTo.length > 0 ? 'published' : 'failed';
  const { error: saveError } = await db
    .from(TABLE)
    .update({
      status,
      accounts: [],
      error: errors.length > 0 ? `Not sent to ${errors.join('; ')}` : null,
      ...(publishedTo.length > 0 && { platforms: publishedTo })
    })
    .eq('id', id);
  if (saveError) throw new Error(saveError.message);
  return status;
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return NextResponse.json({ success: false }, { status: 401 });

  try {
    const db = getSupabaseAdmin();

    // A run that died halfway may or may not have posted, so it is not retried
    const interrupted = await db
      .from(TABLE)
      .update({ status: 'failed', accounts: [], error: 'Interrupted while sending. Check the channel before posting again.' })
      .eq('status', 'publishing')
      .lt('attempted_at', ago(10 * MINUTE));
    if (interrupted.error) throw new Error(interrupted.error.message);

    // After a long outage, old posts are reported rather than published days late
    const missed = await db
      .from(TABLE)
      .update({ status: 'failed', accounts: [], error: 'Missed by more than a day, so it was not sent.' })
      .eq('status', 'scheduled')
      .lt('scheduled_at', ago(24 * 60 * MINUTE));
    if (missed.error) throw new Error(missed.error.message);

    const { data, error } = await db
      .from(TABLE)
      .select('id')
      .eq('status', 'scheduled')
      .lte('scheduled_at', new Date().toISOString())
      .order('scheduled_at')
      .limit(BATCH);
    if (error) throw new Error(error.message);

    const results = await Promise.allSettled((data || []).map((post) => sendPost(db, post.id)));
    for (const r of results) {
      if (r.status === 'rejected') console.error('[Social send-due]', r.reason);
    }
    return NextResponse.json({ success: true, processed: results.length });
  } catch (err) {
    console.error('[Social send-due]', (err as Error).message);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
