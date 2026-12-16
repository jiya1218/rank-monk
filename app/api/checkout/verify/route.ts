import { NextResponse } from 'next/server';
import { publicUser, updateAccount } from '@/lib/accounts';
import { getSessionUser, unauthorized } from '@/lib/session';
import { PLAN_CONFIG, type PlanTier } from '@/types';

// TODO: confirm the payment with Razorpay before activating the plan.
export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return unauthorized();

    const { plan, paymentId, couponCode = '' } = await req.json();
    if (typeof plan !== 'string' || !Object.hasOwn(PLAN_CONFIG, plan)) {
      return NextResponse.json({ success: false, error: 'Unknown plan' }, { status: 400 });
    }

    const changes = {
      paid: true,
      plan: plan as PlanTier,
      payment_id: String(paymentId || '').slice(0, 100),
      coupon_used: String(couponCode).slice(0, 40)
    };
    await updateAccount(user.email, changes);
    return NextResponse.json({ success: true, user: publicUser({ ...user, ...changes }) });
  } catch (err) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}
