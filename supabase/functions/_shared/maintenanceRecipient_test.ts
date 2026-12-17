import { assertEquals, assertThrows } from 'https://deno.land/std@0.190.0/testing/asserts.ts';
import { verifiedMaintenanceRecipient } from './maintenanceRecipient.ts';
import { processMaintenanceReminders } from './maintenanceDigest.ts';

const account = { email: 'owner@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' };

Deno.test('manual reminders reject another recipient even when requested by an authenticated user', () => {
  assertThrows(() => verifiedMaintenanceRecipient(account, 'stranger@example.com'));
});

Deno.test('manual reminders accept the verified account inbox', () => {
  assertEquals(verifiedMaintenanceRecipient(account, ' OWNER@example.com '), 'owner@example.com');
});

Deno.test('manual reminders require a verified email', () => {
  assertThrows(() => verifiedMaintenanceRecipient({ email: account.email, email_confirmed_at: null }));
  assertThrows(() => verifiedMaintenanceRecipient(null));
});

Deno.test('email changes use the current verified account address', () => {
  const changed = { ...account, email: 'new@example.com' };
  assertThrows(() => verifiedMaintenanceRecipient(changed, account.email));
  assertEquals(verifiedMaintenanceRecipient(changed), 'new@example.com');
});

function fixture(user: typeof account | null = account, authError: unknown = null) {
  const messages: { to: string[]; html: string }[] = [];
  const lookups: string[] = [];
  const updates: Record<string, unknown>[] = [];
  const records: Record<string, Record<string, unknown>[]> = {
    maintenance_notification_settings: [{
      user_id: 'owner-id', email_address: 'stranger@example.com', email_enabled: true,
      notify_monthly: false, notify_weekly: true, notify_due_date: true,
      max_reminder_frequency: 'weekly', last_reminder_sent_at: null,
    }],
    user_profiles: [{ user_id: 'owner-id', full_name: 'Owner', time_zone: 'America/New_York' }],
    user_maintenance_tasks: [
      { user_id: 'owner-id', title: '<saved task>', next_due: '2026-12-17', is_active: true },
      { user_id: 'other-id', title: 'Private foreign task', next_due: '2026-12-17', is_active: true },
    ],
  };
  const supabase = {
    auth: { admin: { getUserById(id: string) {
      lookups.push(id);
      return Promise.resolve({ data: { user }, error: authError });
    } } },
    from(table: string) {
      let rows = records[table] ?? [];
      const query = {
        select(_columns: string) { return query; },
        eq(column: string, value: unknown) {
          rows = rows.filter(row => row[column] === value);
          return query;
        },
        update(values: Record<string, unknown>) { updates.push(values); return query; },
        maybeSingle() { return Promise.resolve({ data: rows[0] ?? null, error: null }); },
        then(resolve: (result: { data: typeof rows; error: null }) => unknown) {
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return query;
    },
  };
  const resend = { emails: { send(message: { to: string[]; html: string }) {
    messages.push(message);
    return Promise.resolve({ data: { id: 'test-id' }, error: null });
  } } } as unknown as Parameters<typeof processMaintenanceReminders>[1];
  return { supabase, resend, messages, lookups, updates };
}

Deno.test('scheduled reminders ignore alternate saved addresses and verify the settings owner', async () => {
  const f = fixture();
  const result = await processMaintenanceReminders(f.supabase, f.resend, new Date('2026-12-17T15:00:00Z'));
  assertEquals(result.sent, 1);
  assertEquals(f.lookups, ['owner-id']);
  assertEquals(f.messages[0].to, ['owner@example.com']);
});

Deno.test('scheduled reminders include only escaped saved tasks owned by the recipient', async () => {
  const f = fixture();
  await processMaintenanceReminders(f.supabase, f.resend, new Date('2026-12-17T15:00:00Z'));
  assertEquals(f.messages[0].html.includes('&lt;saved task&gt;'), true);
  assertEquals(f.messages[0].html.includes('Private foreign task'), false);
});

Deno.test('scheduled reminders skip unverified accounts without recording a send', async () => {
  const f = fixture({ ...account, email_confirmed_at: '' });
  const result = await processMaintenanceReminders(f.supabase, f.resend, new Date('2026-12-17T15:00:00Z'));
  assertEquals(result.sent, 0);
  assertEquals(f.messages.length, 0);
  assertEquals(f.updates.length, 0);
});

Deno.test('scheduled reminders fail closed when account lookup fails', async () => {
  const f = fixture(null, new Error('Auth unavailable'));
  const result = await processMaintenanceReminders(f.supabase, f.resend, new Date('2026-12-17T15:00:00Z'));
  assertEquals(result.sent, 0);
  assertEquals(f.messages.length, 0);
});