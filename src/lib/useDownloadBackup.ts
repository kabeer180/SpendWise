import { useCallback } from 'react';
import { useStore } from '../state/store';
import { errorMessage, useToast } from '../components/Toast';
import { createBackup } from '../domain/backup';
import { downloadText } from './files';

/** Downloads a full backup and records when it was made, which resets the backup reminder. */
export function useDownloadBackup(): () => Promise<void> {
  const { data, today, actions } = useStore();
  const toast = useToast();
  return useCallback(async () => {
    const at = new Date();
    const settings = { ...data.settings, lastBackupAt: at.toISOString(), backupReminderSnoozedUntil: null };
    const json = JSON.stringify(createBackup({ ...data, settings }, at), null, 2);
    downloadText(`spendwise-backup-${today}.json`, json, 'application/json');
    try {
      await actions.updateSettings({ lastBackupAt: settings.lastBackupAt, backupReminderSnoozedUntil: null });
      toast.success('Backup downloaded. Keep a copy off this device, for example in Google Drive or your email.');
    } catch (err) {
      toast.error(errorMessage(err, 'The backup was downloaded, but SpendWise could not note the date.'));
    }
  }, [data, today, actions, toast]);
}
