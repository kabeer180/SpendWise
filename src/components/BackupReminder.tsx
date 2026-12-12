import { useState } from 'react';
import { Download, ShieldAlert } from 'lucide-react';
import { useStore } from '../state/store';
import { backupReminder, snoozeUntil } from '../domain/backupReminder';
import { useDownloadBackup } from '../lib/useDownloadBackup';
import { Button, Card } from './ui';
import { errorMessage, useToast } from './Toast';

/** Dashboard card that asks for a backup when the last one is old or missing. */
export function BackupReminderCard() {
  const { data, today, actions } = useStore();
  const toast = useToast();
  const downloadBackup = useDownloadBackup();
  const [busy, setBusy] = useState(false);
  const reminder = backupReminder(data);
  if (!reminder) return null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden /> Time for a backup
        </span>
      }
      description={`${reminder.message} If this browser's data is cleared or you lose the device, a backup is the only way to get them back.`}
      className="mb-6"
    >
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => run(downloadBackup)}>
          <Download className="h-4 w-4" aria-hidden /> Download backup
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => run(() => actions.updateSettings({ backupReminderSnoozedUntil: snoozeUntil(today) }))}
        >
          Remind me in a week
        </Button>
      </div>
    </Card>
  );
}
