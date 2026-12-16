import { createHash, randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { getSessionUser, unauthorized } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase';

const TABLE = 'scheduled_social_posts';
const BUCKET = 'social-media';
const PLATFORMS = ['instagram', 'facebook', 'linkedin', 'twitter'];
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_WAITING = 100;

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

// Stored as a hash so the queue holds no customer emails
const getOwner = async () => {
  const user = await getSessionUser();
  return user ? createHash('sha256').update(user.email).digest('hex') : null;
};

const isSetUp = () => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.CRON_SECRET);

const serverError = (err: unknown) => {
  console.error('[Social schedule]', (err as Error).message);
  return fail('The schedule could not be reached. Please try again.', 500);
};

export async function GET() {
  const owner = await getOwner();
  if (!owner) return unauthorized();
  if (!isSetUp()) return NextResponse.json({ success: true, posts: [] });

  try {
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .select('id, content, image_url, platforms, scheduled_at, status, attempted_at, error')
      .eq('owner_hash', owner)
      .order('scheduled_at', { ascending: false })
      .limit(MAX_WAITING);
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, posts: data });
  } catch (err) {
    return serverError(err);
  }
}

export async function POST(req: Request) {
  const owner = await getOwner();
  if (!owner) return unauthorized();
  if (!isSetUp()) return fail('Scheduling is not set up on this site yet.', 503);

  let body: any;
  let image: FormDataEntryValue | null;
  try {
    const form = await req.formData();
    body = JSON.parse(String(form.get('post')));
    image = form.get('image');
  } catch {
    return fail('Invalid post.', 400);
  }

  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  const when = new Date(body?.scheduledAt);
  const accounts = (Array.isArray(body?.accounts) ? body.accounts : []).map((a: any) => ({
    platform: String(a?.platform || ''),
    id: String(a?.id || ''),
    token: String(a?.token || '')
  }));
  let imageUrl: string | null = null;
  if (typeof body?.imageUrl === 'string' && body.imageUrl) {
    if (!body.imageUrl.startsWith('https://') || body.imageUrl.length > 4000) return fail('That image cannot be used.', 400);
    imageUrl = body.imageUrl;
  }

  if (content.length > 5000) return fail('The caption is too long.', 400);
  if (isNaN(when.getTime()) || when.getTime() <= Date.now()) return fail('Pick a time in the future.', 400);
  if (
    accounts.length === 0 ||
    accounts.length > PLATFORMS.length ||
    accounts.some((a: any) => !PLATFORMS.includes(a.platform) || !a.id || !a.token || a.token.length > 2000)
  ) {
    return fail('Connect a social account first.', 400);
  }

  let jpeg: Buffer | null = null;
  if (image instanceof File) {
    if (image.size > MAX_IMAGE_BYTES) return fail('The image is too large.', 400);
    jpeg = Buffer.from(await image.arrayBuffer());
    if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return fail('The image must be a JPEG.', 400);
  }

  if (!content && !jpeg && !imageUrl) return fail('Write a caption or attach an image first.', 400);
  if (accounts.some((a: any) => a.platform === 'instagram') && !jpeg && !imageUrl) {
    return fail('Instagram posts need an image.', 400);
  }

  try {
    const db = getSupabaseAdmin();
    const { count, error: countError } = await db
      .from(TABLE)
      .select('id', { count: 'exact', head: true })
      .eq('owner_hash', owner)
      .eq('status', 'scheduled');
    if (countError) throw new Error(countError.message);
    if ((count || 0) >= MAX_WAITING) return fail(`You can have up to ${MAX_WAITING} posts waiting.`, 400);

    const id = randomUUID();
    if (jpeg) {
      const { error } = await db.storage.from(BUCKET).upload(`${id}.jpg`, jpeg, { contentType: 'image/jpeg' });
      if (error) throw new Error(error.message);
      imageUrl = db.storage.from(BUCKET).getPublicUrl(`${id}.jpg`).data.publicUrl;
    }

    const { error } = await db.from(TABLE).insert({
      id,
      owner_hash: owner,
      content,
      image_url: imageUrl,
      accounts,
      platforms: accounts.map((a: any) => a.platform),
      scheduled_at: when.toISOString()
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, id });
  } catch (err) {
    return serverError(err);
  }
}

/** Cancels a waiting post, or clears a finished one from the list. */
export async function DELETE(req: Request) {
  const owner = await getOwner();
  if (!owner) return unauthorized();
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail('Post id required.', 400);

  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from(TABLE)
      .delete()
      .eq('id', id)
      .eq('owner_hash', owner)
      .neq('status', 'publishing')
      .select('id, status');
    if (error) throw new Error(error.message);
    if (!data?.length) return fail('This post is already being sent or no longer exists.', 409);
    if (data[0].status === 'scheduled') await db.storage.from(BUCKET).remove([`${id}.jpg`]);
    return NextResponse.json({ success: true, status: data[0].status });
  } catch (err) {
    return serverError(err);
  }
}
