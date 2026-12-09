import { FormEvent, useCallback, useEffect, useState } from "react";
import { KeyRound, Laptop, QrCode, RefreshCw, ShieldCheck, Smartphone, Trash2, Wifi } from "lucide-react";
import QRCode from "qrcode";

import { formatDateTime } from "../lib/dates";
import { DailyPlanApi, PairingSessionInfo, SyncStatusSnapshot } from "../lib/ipc";

function parsePairingLink(raw: string): { ip: string; port: number; pin: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const normalized = trimmed.startsWith("dailyplan://")
      ? trimmed.replace("dailyplan://", "http://")
      : trimmed;
    const url = new URL(normalized);
    const ip = url.searchParams.get("ip")?.trim() || url.hostname;
    const port = Number.parseInt(url.searchParams.get("port") || url.port || "47831", 10) || 47831;
    const pin = url.searchParams.get("pin")?.trim() || "";
    if (!ip || pin.length !== 6) return null;
    return { ip, port, pin };
  } catch {
    return null;
  }
}

interface SyncPanelProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
}

export function SyncPanel({ api, onDataChanged }: SyncPanelProps) {
  const [status, setStatus] = useState<SyncStatusSnapshot | null>(null);
  const [pairingInfo, setPairingInfo] = useState<PairingSessionInfo | null>(null);
  const [qrSvg, setQrSvg] = useState<string>("");
  const [quickPairInput, setQuickPairInput] = useState<string>("");
  const [peerIp, setPeerIp] = useState<string>("");
  const [peerPort, setPeerPort] = useState<string>("47831");
  const [pinInput, setPinInput] = useState<string>("");
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const targetUrl = pairingInfo?.setupUrl;
    if (!targetUrl) {
      setQrSvg("");
      return;
    }
    let cancelled = false;
    void QRCode.toString(targetUrl, {
      type: "svg",
      margin: 1,
      width: 172,
      color: { dark: "#103221", light: "#ffffff" },
    })
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg("");
      });
    return () => {
      cancelled = true;
    };
  }, [pairingInfo?.setupUrl]);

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

  const handleQuickPair = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parsePairingLink(quickPairInput);
    if (!parsed) {
      setError("Format kode Quick Pair tidak valid. Tempel tautan dailyplan://pair?ip=...&port=...&pin=...");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const paired = await api.pairWithDevice(parsed.ip, parsed.port, parsed.pin);
      setQuickPairInput("");
      const syncRes = await api.syncWithPeer(paired.peerDeviceId).catch(() => null);
      setNotice(
        syncRes
          ? `Terhubung & tersinkron otomatis dengan ${paired.peerName} (pushed ${syncRes.itemsPushed}, pulled ${syncRes.itemsPulled}).`
          : `Paired with ${paired.peerName} (AES-256-GCM key exchanged).`
      );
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

      {/* Active Pairing PIN & Smart Setup QR */}
      {(pairingInfo || status?.activePairingPin) && (
        <div className="qr-setup-card" style={{ marginBottom: 14 }}>
          {qrSvg && (
            <div
              className="qr-code-frame"
              aria-label="Mobile Setup QR Code"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          )}
          <div className="qr-setup-info">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <ShieldCheck size={15} />
              <strong>Pairing PIN: {pairingInfo?.pin ?? status?.activePairingPin}</strong>
              <span>· Port {status?.listenPort ?? 47831}</span>
            </div>
            <p className="meta-text" style={{ margin: "4px 0 6px" }}>
              <QrCode size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
              Scan QR ini dengan kamera HP di Wi-Fi / Hotspot yang sama untuk langsung mengunduh{" "}
              <strong>APK Android</strong> &amp; menyalin kode <strong>Auto-Pair</strong>.
            </p>
            {pairingInfo?.setupUrl && (
              <div className="mono" style={{ fontSize: 11.5, wordBreak: "break-all" }}>
                Setup URL: {pairingInfo.setupUrl}
              </div>
            )}
            {pairingInfo?.pairingPayload && (
              <div className="mono" style={{ marginTop: 3, fontSize: 11.5, wordBreak: "break-all" }}>
                {pairingInfo.pairingPayload}
              </div>
            )}
            <div className="meta-text" style={{ marginTop: 6 }}>
              <Smartphone size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
              {status?.androidApkPath
                ? `APK siap diunduh: ${status.androidApkPath.split(/[\\/]/).pop()}`
                : "Tips: letakkan file DailyPlan-v0.3.0-android.apk di samping DailyPlan.exe agar tombol Download APK aktif otomatis."}
            </div>
          </div>
        </div>
      )}

      {/* 1-Tap Quick Pair (Paste Code from Setup QR page) */}
      <form className="form-row" onSubmit={(e) => void handleQuickPair(e)} style={{ marginBottom: 12 }}>
        <input
          aria-label="Quick Pair Code"
          className="text-input mono"
          value={quickPairInput}
          onChange={(e) => setQuickPairInput(e.target.value)}
          placeholder="Tempel kode Auto-Pair (dailyplan://pair?ip=...&pin=...)"
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!quickPairInput.trim()}
        >
          Quick Pair
        </button>
      </form>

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
