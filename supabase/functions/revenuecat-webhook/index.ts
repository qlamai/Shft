// supabase/functions/revenuecat-webhook/index.ts
// Handles RevenueCat subscription events and updates public.subscriptions.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';

interface RevenueCatEvent {
  type: string;
  app_user_id: string;
  expiration_at_ms?: number | null;
  product_id?: string;
  purchased_at_ms?: number;
  environment?: string;
}

interface RevenueCatPayload {
  api_version?: string;
  event: RevenueCatEvent;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  // 1. Verify Authorization Header against REVENUECAT_WEBHOOK_SECRET
  const expectedSecret = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  if (!expectedSecret) {
    return new Response(JSON.stringify({ error: 'Webhook secret not configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('Authorization') ?? req.headers.get('authorization');
  const providedSecret = authHeader?.replace(/^Bearer\s+/i, '').trim();

  if (!providedSecret || providedSecret !== expectedSecret.trim()) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let payload: RevenueCatPayload;
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const event = payload?.event;
  if (!event || !event.app_user_id) {
    return new Response(JSON.stringify({ error: 'Missing event or app_user_id' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const userId = event.app_user_id;
  const eventType = event.type;
  const expirationMs = event.expiration_at_ms ?? null;
  const expiresAt = expirationMs ? new Date(expirationMs).toISOString() : null;

  // Determine plan based on event type and expiration timestamp
  let plan: 'free' | 'plus' = 'free';

  switch (eventType) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
    case 'UNCANCELLATION':
    case 'NON_RENEWING_PURCHASE':
      plan = 'plus';
      break;

    case 'CANCELLATION':
      // Cancellation means auto-renew turned off; user retains plus until expiration date
      if (expirationMs && expirationMs > Date.now()) {
        plan = 'plus';
      } else {
        plan = 'free';
      }
      break;

    case 'EXPIRATION':
      plan = 'free';
      break;

    case 'BILLING_ISSUE':
      // Grace period check
      if (expirationMs && expirationMs > Date.now()) {
        plan = 'plus';
      } else {
        plan = 'free';
      }
      break;

    default:
      console.log(`[RevenueCat] Unhandled event type: ${eventType} for user ${userId}`);
      if (expirationMs && expirationMs > Date.now()) {
        plan = 'plus';
      } else {
        plan = 'free';
      }
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  // 2. Upsert into public.subscriptions
  const { error } = await adminClient.from('subscriptions').upsert({
    user_id: userId,
    plan,
    expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    console.error(`[RevenueCat] Failed to update subscription for ${userId}:`, error.message);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 3. If plan became 'free', clear any group boosts owned by this user
  if (plan === 'free') {
    await adminClient
      .from('groups')
      .update({ boosted_by: null })
      .eq('boosted_by', userId);
  }

  console.log(`[RevenueCat] Successfully processed ${eventType} for user ${userId} -> plan: ${plan}`);

  return new Response(JSON.stringify({ received: true, plan, userId }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});

