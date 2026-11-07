// supabase/functions/delete-account/index.ts
// Securely deletes user data, storage assets, and auth user account.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.1';

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // 1. Authenticate calling user
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 2. Clean up user's avatar in storage
    const { data: avatarFiles } = await adminClient.storage
      .from('avatars')
      .list(user.id);

    if (avatarFiles && avatarFiles.length > 0) {
      const pathsToDelete = avatarFiles.map((f) => `${user.id}/${f.name}`);
      await adminClient.storage.from('avatars').remove(pathsToDelete);
    }

    // 3. Delete user via Supabase Auth Admin API
    // All DB tables (profiles, vlogs, clips, push_tokens, group_members, reactions, etc.)
    // have ON DELETE CASCADE references to auth.users or profiles, so they are purged automatically.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(
      user.id,
    );

    if (deleteError) {
      throw new Error(`Failed to delete auth user: ${deleteError.message}`);
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Account deleted successfully.',
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('delete-account error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});

