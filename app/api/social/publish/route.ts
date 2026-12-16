import { NextResponse } from 'next/server';
import { publishToPlatform } from '@/lib/socialPublish';
import { getSessionUser, unauthorized } from '@/lib/session';

export async function POST(req: Request) {
  try {
    if (!(await getSessionUser())) return unauthorized();

    const { platform, accountId, accessToken, message, imageUrl } = await req.json();

    if (!platform || !accountId || !accessToken) {
      return NextResponse.json({ success: false, error: 'Missing platform, accountId, or accessToken' }, { status: 400 });
    }

    return NextResponse.json(await publishToPlatform({ platform, accountId, accessToken, message, imageUrl }));
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}
