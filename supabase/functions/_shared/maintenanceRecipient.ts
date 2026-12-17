type ReminderAccount = {
  email?: string | null;
  email_confirmed_at?: string | null;
};

// Saved preferences and request bodies do not establish ownership of an inbox.
export function verifiedMaintenanceRecipient(
  user: ReminderAccount | null,
  requestedEmail?: string,
): string {
  const email = user?.email?.trim().toLowerCase();
  if (!email || !user?.email_confirmed_at) {
    throw new Error('A verified account email is required for maintenance reminders');
  }
  if (requestedEmail !== undefined && requestedEmail.trim().toLowerCase() !== email) {
    throw new Error('Maintenance reminders can only be sent to your verified account email');
  }
  return email;
}