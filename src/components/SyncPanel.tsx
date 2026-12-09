import { FormEvent, useCallback, useEffect, useState } from "react";
import { KeyRound, Laptop, RefreshCw, ShieldCheck, Trash2, Wifi } from "lucide-react";

import { formatDateTime } from "../lib/dates";
import { DailyPlanApi, PairingSessionInfo, SyncStatusSnapshot } from "../lib/ipc";

interface SyncPanelProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
}

export function SyncPanel({ api, onDataChanged }: SyncPanelProps) {
  const [status, setStatus] = useState<SyncStatusSnapshot | null>(null);
  const [pairingInfo, setPairingInfo] = useState<PairingSessionInfo | null>(null);
  const [peerIp, setPeerIp] = useState<string>("");
  const [peerPort, setPeerPort] = useState<string>("47831");
  const [pinInput, setPinInput] = useState<string>("");
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setStatus(await api.getSyncStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStartPairing = async () => {
    setError(null);
    setNotice(null);
    try {
      const info = await api.startPairingSession();
      setPairingInfo(info);
      setNotice("Pairing PIN generated (valid for 2 minutes). Enter it on your other device.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePair = async (e: FormEvent) => {
    e.preventDefault();
    if (!peerIp.trim() || !pinInput.trim()) return;
    setError(null);
    setNotice(null);
    const portNum = Number.parseInt(peerPort, 10) || 47831;
    try {
      const paired = await api.pairWithDevice(peerIp.trim(), portNum, pinInput.trim());
      setPeerIp("");
      setPinInput("");
      setNotice(`Paired with ${paired.peerName} (AES-256-GCM key exchanged).`);
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSyncPeer = async (peerDeviceId: string) => {
    setError(null);
    setNotice(null);
    setSyncingId(peerDeviceId);
    try {
      const res = await api.syncWithPeer(peerDeviceId);
      const conflictSuffix =
        res.conflictsCount > 0
          ? ` (${res.conflictsCount} Daily Note conflict copy saved)`
          : "";
      setNotice(
        `Synced with ${res.peerName}: pushed ${res.itemsPushed}, pulled ${res.itemsPulled}${conflictSuffix}.`
      );
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      await load();
    } finally {
      setSyncingId(null);
    }
  };

  const handleUnpair = async (peerDeviceId: string) => {
    setError(null);
    setNotice(null);
    try {
      await api.removeSyncPeer(peerDeviceId);
      setNotice("Device unpaired and local key revoked.");
      await load();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const localIps = status?.localIps ?? [];

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h2 className="card-title" style={{ margin: 0 }}>
            Same-Subnet LAN Sync (Zero Server)
          </h2>
          <p className="page-subtitle">
            Encrypted AES-256-GCM peer sync restricted strictly to your active Wi-Fi/Hotspot subnet.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void handleStartPairing()}>
          <KeyRound size={13} />
          <span>Show Pairing PIN</span>
        </button>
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

      {/* Local Network Status */}
      <div className="info-grid" style={{ marginBottom: 14 }}>
        <span className="info-label">Listen Port</span>
        <span className="info-value mono">{status?.listenPort ?? 47831}</span>
        <span className="info-label">Active Local Subnets</span>
        <span className="info-value mono">
          {localIps.length === 0
            ? "No private Wi-Fi/LAN detected (connect Wi-Fi or Mobile Hotspot)"
            : localIps.map((i) => `${i.ip} (${i.cidr})`).join(" · ")}
        </span>
      </div>

      {/* Active Pairing PIN */}
      {(pairingInfo || status?.activePairingPin) && (
        <div className="notice-banner" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <ShieldCheck size={15} />
            <strong>Pairing PIN: {pairingInfo?.pin ?? status?.activePairingPin}</strong>
            <span>· Port {status?.listenPort ?? 47831}</span>
          </div>
          {pairingInfo?.pairingPayload && (
            <div className="mono" style={{ marginTop: 4, fontSize: 11.5 }}>
              {pairingInfo.pairingPayload}
            </div>
          )}
        </div>
      )}

      {/* Pair New Device Form */}
      <form className="form-grid-3" onSubmit={(e) => void handlePair(e)} style={{ marginBottom: 16 }}>
        <label className="field">
          <span>Peer Local IP</span>
          <input
            aria-label="Peer Local IP"
            className="text-input mono"
            value={peerIp}
            onChange={(e) => setPeerIp(e.target.value)}
            placeholder="e.g. 192.168.1.25"
          />
        </label>
        <label className="field">
          <span>Port</span>
          <input
            aria-label="Peer Port"
            className="text-input mono"
            value={peerPort}
            onChange={(e) => setPeerPort(e.target.value)}
            placeholder="47831"
          />
        </label>
        <label className="field">
          <span>6-Digit PIN</span>
          <div className="form-row">
            <input
              aria-label="Pairing PIN"
              className="text-input mono"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="123456"
              maxLength={6}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!peerIp.trim() || pinInput.trim().length !== 6}
            >
              Pair
            </button>
          </div>
        </label>
      </form>

      {/* Paired Peers */}
      <h3 className="agenda-subheading">Paired Devices ({status?.peers.length ?? 0})</h3>
      {(status?.peers.length ?? 0) === 0 ? (
        <p className="meta-text" style={{ marginBottom: 14 }}>
          No paired devices yet. On public Wi-Fi with AP Isolation, use Mobile Hotspot (0 internet quota).
        </p>
      ) : (
        <div className="links-list" style={{ marginBottom: 14 }}>
          {status!.peers.map((p) => (
            <div key={p.peerDeviceId} className="link-row">
              <Laptop size={14} className="brand-icon" />
              <span className="link-title">
                <strong>{p.peerName}</strong>{" "}
                <span className="meta-text mono">
                  ({p.lastKnownIp ?? "?"}:{p.lastKnownPort ?? 47831})
                </span>
                {p.lastSyncAt && (
                  <span className="meta-text"> · Last sync: {formatDateTime(p.lastSyncAt)}</span>
                )}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                disabled={syncingId === p.peerDeviceId}
                onClick={() => void handleSyncPeer(p.peerDeviceId)}
              >
                <RefreshCw size={12} />
                <span>{syncingId === p.peerDeviceId ? "Syncing..." : "Sync Now"}</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Unpair ${p.peerName}`}
                onClick={() => void handleUnpair(p.peerDeviceId)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Recent Sync Logs */}
      {(status?.recentLogs.length ?? 0) > 0 && (
        <>
          <h3 className="agenda-subheading">Recent Sync Logs</h3>
          <div className="links-list" style={{ marginBottom: 0 }}>
            {status!.recentLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="link-row">
                <Wifi size={13} className="brand-icon" />
                <span className="link-title">
                  {formatDateTime(log.startedAt)} · pushed {log.itemsPushed}, pulled {log.itemsPulled}
                  {log.conflictsCount > 0 ? `, conflicts ${log.conflictsCount}` : ""}
                  {log.errorMessage ? ` · ${log.errorMessage}` : ""}
                </span>
                <span className={`badge ${log.status === "failed" ? "priority-4" : ""}`}>
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
