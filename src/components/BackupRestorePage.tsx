import React, { useRef, useState } from 'react';
import { ArrowLeft, Download, Upload, RefreshCw, Check, AlertCircle } from 'lucide-react';
import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/shareUtils';

interface BackupRestorePageProps {
  pendingSyncCount: number;
  onBack: () => void;
  onRefreshData: () => Promise<void>;
}

export const BackupRestorePage: React.FC<BackupRestorePageProps> = ({
  pendingSyncCount,
  onBack,
  onRefreshData,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const handleExportBackup = async () => {
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const data = await api.downloadBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const dateStr = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(blob, `Live-Security-Billing-Backup-${dateStr}.json`);
      setMsg('Full backup downloaded!');
    } catch (e) {
      setErr((e as Error).message || 'Backup export failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      !window.confirm(
        'Restoring from a backup file will replace current invoices, customers, products, and settings. Continue?'
      )
    ) {
      return;
    }
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await api.restoreBackup(json);
      await onRefreshData();
      setMsg('Backup restored successfully!');
    } catch (e) {
      setErr((e as Error).message || 'Invalid backup file');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const count = await api.flushOfflineQueue();
      await onRefreshData();
      setMsg(count > 0 ? `Synced ${count} offline record(s).` : 'Everything is up to date.');
    } catch (e) {
      setErr((e as Error).message || 'Sync failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-lg font-bold text-slate-900">Backup & Restore</h1>
          <p className="text-xs text-slate-500">Protect & sync your business data</p>
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
          <Check className="h-4 w-4" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-800">
          <AlertCircle className="h-4 w-4" />
          <span>{err}</span>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Export Full Backup</h2>
        <p className="text-xs text-slate-600">
          Downloads all customers, products, invoices, payments, business settings, and your Word template as a single JSON file.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={handleExportBackup}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-sm font-semibold text-white active:bg-sky-700 disabled:opacity-60"
        >
          <Download className="h-4 w-4" /> Download Backup (.json)
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Restore from Backup</h2>
        <p className="text-xs text-slate-600">
          Upload a previously exported backup JSON file to restore all records.
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={handleRestoreFile}
          className="hidden"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 text-sm font-semibold text-slate-800 active:bg-slate-200 disabled:opacity-60"
        >
          <Upload className="h-4 w-4" /> Choose Backup File
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Offline Draft Sync</h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {pendingSyncCount} pending
          </span>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={handleSyncNow}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 text-sm font-semibold text-sky-700 active:bg-sky-100 disabled:opacity-60"
        >
          <RefreshCw className="h-4 w-4" /> Sync Pending Data Now
        </button>
      </div>
    </div>
  );
};
