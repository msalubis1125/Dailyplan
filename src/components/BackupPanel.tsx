import { ChangeEvent, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";

import { toLocalDateStr } from "../lib/dates";
import { DailyPlanApi } from "../lib/ipc";

interface BackupPanelProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
}

export function BackupPanel({ api, onDataChanged }: BackupPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const json = await api.exportBackupJson();
      const filename = `dailyplan-backup-${toLocalDateStr(new Date())}.json`;
      if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }
      setNotice(`Backup exported (${filename}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      const res = await api.importBackupJson(text);
      const conflictNote =
        res.conflictsCount > 0 ? ` (${res.conflictsCount} Daily Note conflict copies saved)` : "";
      setNotice(
        `Restored ${res.appliedCount} records from ${res.sourceDeviceName}${conflictNote}.`
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2 className="card-title" style={{ margin: 0 }}>
            Local Backup &amp; Restore
          </h2>
          <p className="page-subtitle">
            Export all projects, tasks, events, daily notes, and reminders to a portable JSON file (excludes LAN pairing secrets).
          </p>
        </div>
      </div>

      {error && (
        <div className="notice-error" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="notice-banner" style={{ marginBottom: 12 }}>
          {notice}
        </div>
      )}

      <div className="header-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={() => void handleExport()}
        >
          <Download size={14} />
          <span>Export Backup (.json)</span>
        </button>

        <input
          ref={fileRef}
          aria-label="Import Backup File"
          type="file"
          accept=".json,application/json"
          style={{ display: "none" }}
          onChange={(e) => void handleImportFile(e)}
        />
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={14} />
          <span>Import Backup (.json)</span>
        </button>
      </div>
    </section>
  );
}
