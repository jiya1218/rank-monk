import { NextResponse } from 'next/server';
import { updateAccount } from '@/lib/accounts';
import { getSessionUser, unauthorized } from '@/lib/session';

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorized();

    const { domain } = await req.json();
    if (typeof domain !== 'string' || !domain || domain.length > 253) {
      return NextResponse.json({ success: false, error: 'Domain required' }, { status: 400 });
    }

    await updateAccount(user.email, { domain });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}
