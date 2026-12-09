use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, SocketAddr, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult, Database};
use crate::id::now_utc_ms;
use crate::sync::crypto::{
    decode_key_b64, decrypt_envelope, encode_key_b64, encrypt_envelope, generate_pairing_pin,
    generate_shared_key, EncryptedEnvelope, MAX_CLOCK_SKEW_MS,
};
use crate::sync::engine::{SyncDeltaBatch, SyncLogEntry, SyncLogRecord, SyncPeerRecord};
use crate::sync::network::{
    is_remote_on_same_local_subnet, list_private_ipv4_interfaces, LocalSubnetInterface,
};

pub const DEFAULT_SYNC_PORT: u16 = 47831;
const PAIRING_TTL_MS: i64 = 120_000; // 2 minutes
const MAX_HTTP_BODY_BYTES: usize = 8 * 1024 * 1024; // 8 MB safety cap

#[derive(Debug, Clone)]
pub struct ActivePairingSession {
    pub pin: String,
    pub shared_key: [u8; 32],
    pub expires_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingSessionInfo {
    pub pin: String,
    pub expires_at_ms: i64,
    pub local_ips: Vec<LocalSubnetInterface>,
    pub listen_port: u16,
    pub pairing_payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatusSnapshot {
    pub listen_port: u16,
    pub local_ips: Vec<LocalSubnetInterface>,
    pub active_pairing_pin: Option<String>,
    pub active_pairing_expires_at: Option<i64>,
    pub peers: Vec<SyncPeerRecord>,
    pub recent_logs: Vec<SyncLogRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRunResult {
    pub peer_device_id: String,
    pub peer_name: String,
    pub items_pushed: usize,
    pub items_pulled: usize,
    pub conflicts_count: usize,
    pub synced_at_ms: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PingResponse {
    device_id: String,
    device_name: String,
    protocol_version: u32,
    utc_ms: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairConfirmRequest {
    pin: String,
    peer_device_id: String,
    peer_name: String,
    peer_listen_port: u16,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairConfirmResponse {
    device_id: String,
    device_name: String,
    shared_key_b64: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncDeltaPayload {
    since_utc_ms: i64,
    delta: SyncDeltaBatch,
}

/// Shared LAN Sync controller holding the local HTTP peer server port, active
/// short-lived pairing session, and database handle.
pub struct LanSyncServer {
    db: Arc<Mutex<Database>>,
    pairing: Arc<Mutex<Option<ActivePairingSession>>>,
    listen_port: u16,
    allow_loopback_for_tests: bool,
}

impl LanSyncServer {
    pub fn start(
        db: Arc<Mutex<Database>>,
        preferred_port: u16,
        allow_loopback_for_tests: bool,
    ) -> CoreResult<Self> {
        let bind_addr = if allow_loopback_for_tests {
            SocketAddr::from(([127, 0, 0, 1], preferred_port))
        } else {
            SocketAddr::from(([0, 0, 0, 0], preferred_port))
        };

        let listener = TcpListener::bind(bind_addr)
            .or_else(|_| {
                let fallback = if allow_loopback_for_tests {
                    SocketAddr::from(([127, 0, 0, 1], 0))
                } else {
                    SocketAddr::from(([0, 0, 0, 0], 0))
                };
                TcpListener::bind(fallback)
            })
            .map_err(|e| CoreError::InvalidInput(format!("failed to bind LAN sync listener: {e}")))?;

        let listen_port = listener
            .local_addr()
            .map_err(|e| CoreError::InvalidInput(format!("failed to read listener addr: {e}")))?
            .port();

        let pairing: Arc<Mutex<Option<ActivePairingSession>>> = Arc::new(Mutex::new(None));
        let db_bg = Arc::clone(&db);
        let pairing_bg = Arc::clone(&pairing);

        std::thread::spawn(move || {
            for incoming in listener.incoming().flatten() {
                let db_c = Arc::clone(&db_bg);
                let pair_c = Arc::clone(&pairing_bg);
                std::thread::spawn(move || {
                    let _ = handle_connection(incoming, db_c, pair_c, allow_loopback_for_tests);
                });
            }
        });

        Ok(Self {
            db,
            pairing,
            listen_port,
            allow_loopback_for_tests,
        })
    }

    pub fn listen_port(&self) -> u16 {
        self.listen_port
    }

    pub fn start_pairing_session(&self) -> CoreResult<PairingSessionInfo> {
        let pin = generate_pairing_pin()?;
        let shared_key = generate_shared_key()?;
        let expires_at_ms = now_utc_ms() + PAIRING_TTL_MS;

        {
            let mut guard = self
                .pairing
                .lock()
                .map_err(|_| CoreError::InvalidInput("pairing lock poisoned".into()))?;
            *guard = Some(ActivePairingSession {
                pin: pin.clone(),
                shared_key,
                expires_at_ms,
            });
        }

        let local_ips = list_private_ipv4_interfaces();
        let primary_ip = local_ips
            .first()
            .map(|i| i.ip.as_str())
            .unwrap_or("127.0.0.1");
        let pairing_payload = format!(
            "dailyplan://pair?ip={primary_ip}&port={}&pin={pin}",
            self.listen_port
        );

        Ok(PairingSessionInfo {
            pin,
            expires_at_ms,
            local_ips,
            listen_port: self.listen_port,
            pairing_payload,
        })
    }

    pub fn get_status_snapshot(&self) -> CoreResult<SyncStatusSnapshot> {
        let now = now_utc_ms();
        let (active_pairing_pin, active_pairing_expires_at) = {
            let mut guard = self
                .pairing
                .lock()
                .map_err(|_| CoreError::InvalidInput("pairing lock poisoned".into()))?;
            if let Some(ref s) = *guard {
                if s.expires_at_ms > now {
                    (Some(s.pin.clone()), Some(s.expires_at_ms))
                } else {
                    *guard = None;
                    (None, None)
                }
            } else {
                (None, None)
            }
        };

        let db = self
            .db
            .lock()
            .map_err(|_| CoreError::InvalidInput("db lock poisoned".into()))?;
        Ok(SyncStatusSnapshot {
            listen_port: self.listen_port,
            local_ips: list_private_ipv4_interfaces(),
            active_pairing_pin,
            active_pairing_expires_at,
            peers: db.list_sync_peers()?,
            recent_logs: db.list_recent_sync_logs(10)?,
        })
    }

    /// Pairs this device with a peer on the same local subnet using its 6-digit PIN.
    pub fn pair_with_peer(&self, peer_ip: &str, peer_port: u16, pin: &str) -> CoreResult<SyncPeerRecord> {
        let parsed_ip: IpAddr = peer_ip
            .trim()
            .parse()
            .map_err(|_| CoreError::InvalidInput(format!("invalid IP address: {peer_ip}")))?;
        if !is_remote_on_same_local_subnet(parsed_ip, self.allow_loopback_for_tests) {
            return Err(CoreError::InvalidInput(
                "blocked by Same-Subnet Guard: target IP is not on your active local Wi-Fi/LAN subnet".into(),
            ));
        }

        let (my_id, my_name) = {
            let db = self
                .db
                .lock()
                .map_err(|_| CoreError::InvalidInput("db lock poisoned".into()))?;
            (db.get_or_create_device_id()?, db.get_device_name()?)
        };

        let req = PairConfirmRequest {
            pin: pin.trim().to_string(),
            peer_device_id: my_id,
            peer_name: my_name,
            peer_listen_port: self.listen_port,
        };
        let req_bytes = serde_json::to_vec(&req)
            .map_err(|e| CoreError::InvalidInput(format!("serialize pair req: {e}")))?;

        let (status, resp_bytes) =
            http_post_json(parsed_ip, peer_port, "/api/v1/pair/confirm", &req_bytes)?;
        if status != 200 {
            let err_msg = String::from_utf8_lossy(&resp_bytes);
            return Err(CoreError::InvalidInput(format!(
                "pairing rejected ({status}): {err_msg}"
            )));
        }

        let resp: PairConfirmResponse = serde_json::from_slice(&resp_bytes)
            .map_err(|e| CoreError::InvalidInput(format!("invalid pair response: {e}")))?;
        // Validate key format before storing
        let _ = decode_key_b64(&resp.shared_key_b64)?;

        let db = self
            .db
            .lock()
            .map_err(|_| CoreError::InvalidInput("db lock poisoned".into()))?;
        db.upsert_sync_peer(
            &resp.device_id,
            &resp.device_name,
            Some(&parsed_ip.to_string()),
            Some(peer_port),
            Some(&resp.shared_key_b64),
        )?;
        db.get_sync_peer(&resp.device_id)?
            .ok_or_else(|| CoreError::InvalidInput("failed to load newly paired peer".into()))
    }

    /// Runs an encrypted bidirectional delta sync with a trusted same-subnet peer.
    pub fn sync_with_peer(
        &self,
        peer_device_id: &str,
        ip_override: Option<&str>,
        port_override: Option<u16>,
    ) -> CoreResult<SyncRunResult> {
        let started_at = now_utc_ms();

        let (peer, shared_key, my_id, since_ms, out_delta) = {
            let db = self
                .db
                .lock()
                .map_err(|_| CoreError::InvalidInput("db lock poisoned".into()))?;
            let peer = db
                .get_sync_peer(peer_device_id)?
                .ok_or_else(|| CoreError::InvalidInput("unknown peer device".into()))?;
            if !peer.is_trusted {
                return Err(CoreError::InvalidInput("peer is not trusted".into()));
            }
            let key_b64 = db
                .get_peer_shared_key_b64(peer_device_id)?
                .ok_or_else(|| CoreError::InvalidInput("missing shared key for peer".into()))?;
            let key = decode_key_b64(&key_b64)?;
            let my_id = db.get_or_create_device_id()?;
            let since = peer.last_sync_at.unwrap_or(0);
            let delta = db.export_delta_since(since)?;
            (peer, key, my_id, since, delta)
        };

        let target_ip_str = ip_override
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .or(peer.last_known_ip.as_deref())
            .ok_or_else(|| CoreError::InvalidInput("peer IP address unknown".into()))?;
        let target_port = port_override
            .or_else(|| peer.last_known_port.map(|p| p as u16))
            .unwrap_or(DEFAULT_SYNC_PORT);

        let target_ip: IpAddr = target_ip_str
            .parse()
            .map_err(|_| CoreError::InvalidInput(format!("invalid peer IP: {target_ip_str}")))?;

        if !is_remote_on_same_local_subnet(target_ip, self.allow_loopback_for_tests) {
            let msg = "blocked by Same-Subnet Guard: peer IP is outside your active local Wi-Fi/LAN subnet";
            if let Ok(db) = self.db.lock() {
                let _ = db.record_sync_log(SyncLogEntry {
                    peer_device_id,
                    started_at,
                    status: "failed",
                    items_pushed: 0,
                    items_pulled: 0,
                    conflicts_count: 0,
                    error_message: Some(msg),
                });
            }
            return Err(CoreError::InvalidInput(msg.into()));
        }

        let items_pushed = out_delta.total_items();
        let payload_bytes = serde_json::to_vec(&SyncDeltaPayload {
            since_utc_ms: since_ms,
            delta: out_delta,
        })
        .map_err(|e| CoreError::InvalidInput(format!("serialize delta: {e}")))?;

        let envelope = encrypt_envelope(&shared_key, &my_id, now_utc_ms(), &payload_bytes)?;
        let req_bytes = serde_json::to_vec(&envelope)
            .map_err(|e| CoreError::InvalidInput(format!("serialize envelope: {e}")))?;

        let post_result = http_post_json(target_ip, target_port, "/api/v1/sync/delta", &req_bytes);
        let (status, resp_bytes) = match post_result {
            Ok(v) => v,
            Err(e) => {
                if let Ok(db) = self.db.lock() {
                    let err_str = e.to_string();
                    let _ = db.record_sync_log(SyncLogEntry {
                        peer_device_id,
                        started_at,
                        status: "failed",
                        items_pushed: 0,
                        items_pulled: 0,
                        conflicts_count: 0,
                        error_message: Some(&err_str),
                    });
                }
                return Err(e);
            }
        };

        if status != 200 {
            let msg = format!("peer returned HTTP {status}: {}", String::from_utf8_lossy(&resp_bytes));
            if let Ok(db) = self.db.lock() {
                let _ = db.record_sync_log(SyncLogEntry {
                    peer_device_id,
                    started_at,
                    status: "failed",
                    items_pushed: 0,
                    items_pulled: 0,
                    conflicts_count: 0,
                    error_message: Some(&msg),
                });
            }
            return Err(CoreError::InvalidInput(msg));
        }

        let resp_env: EncryptedEnvelope = serde_json::from_slice(&resp_bytes)
            .map_err(|e| CoreError::InvalidInput(format!("invalid encrypted response: {e}")))?;
        let plain_resp =
            decrypt_envelope(&shared_key, &resp_env, now_utc_ms(), MAX_CLOCK_SKEW_MS)?;
        let incoming_payload: SyncDeltaPayload = serde_json::from_slice(&plain_resp)
            .map_err(|e| CoreError::InvalidInput(format!("invalid decrypted delta: {e}")))?;

        let synced_at_ms = now_utc_ms();
        let db = self
            .db
            .lock()
            .map_err(|_| CoreError::InvalidInput("db lock poisoned".into()))?;
        let stats = db.apply_incoming_delta(&incoming_payload.delta, peer_device_id, since_ms)?;
        db.update_peer_sync_watermark(
            peer_device_id,
            synced_at_ms,
            Some(&target_ip.to_string()),
            Some(target_port),
        )?;
        db.record_sync_log(SyncLogEntry {
            peer_device_id,
            started_at,
            status: "success",
            items_pushed,
            items_pulled: stats.applied_count,
            conflicts_count: stats.conflicts_count,
            error_message: None,
        })?;

        Ok(SyncRunResult {
            peer_device_id: peer.peer_device_id,
            peer_name: peer.peer_name,
            items_pushed,
            items_pulled: stats.applied_count,
            conflicts_count: stats.conflicts_count,
            synced_at_ms,
        })
    }
}

fn handle_connection(
    mut stream: TcpStream,
    db: Arc<Mutex<Database>>,
    pairing: Arc<Mutex<Option<ActivePairingSession>>>,
    allow_loopback_for_tests: bool,
) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let peer_addr = stream.peer_addr()?;
    // Enforce Same-Subnet Guard BEFORE parsing any request body!
    if !is_remote_on_same_local_subnet(peer_addr.ip(), allow_loopback_for_tests) {
        return write_http_response(
            &mut stream,
            403,
            "Forbidden",
            br#"{"error":"blocked by Same-Subnet Guard"}"#,
        );
    }

    let mut reader = BufReader::new(stream.try_clone()?);
    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return write_http_response(&mut stream, 400, "Bad Request", b"invalid request");
    }
    let (method, path) = (parts[0], parts[1]);

    let mut content_length: usize = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line)? == 0 {
            break;
        }
        let trimmed = line.trim();
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }

    if content_length > MAX_HTTP_BODY_BYTES {
        return write_http_response(&mut stream, 413, "Payload Too Large", b"payload too large");
    }

    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body)?;
    }

    match (method, path) {
        ("GET", "/api/v1/ping") => {
            let Ok(guard) = db.lock() else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"db lock");
            };
            let (Ok(id), Ok(name)) = (guard.get_or_create_device_id(), guard.get_device_name())
            else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"db err");
            };
            let resp = PingResponse {
                device_id: id,
                device_name: name,
                protocol_version: 1,
                utc_ms: now_utc_ms(),
            };
            let bytes = serde_json::to_vec(&resp).unwrap_or_default();
            write_http_response(&mut stream, 200, "OK", &bytes)
        }
        ("POST", "/api/v1/pair/confirm") => {
            let Ok(req) = serde_json::from_slice::<PairConfirmRequest>(&body) else {
                return write_http_response(&mut stream, 400, "Bad Request", b"invalid json");
            };
            let now = now_utc_ms();
            let shared_key = {
                let Ok(mut pguard) = pairing.lock() else {
                    return write_http_response(
                        &mut stream,
                        500,
                        "Internal Server Error",
                        b"pairing lock",
                    );
                };
                match pguard.as_ref() {
                    Some(sess) if sess.expires_at_ms > now && sess.pin == req.pin => {
                        let key = sess.shared_key;
                        *pguard = None; // one-time use PIN
                        key
                    }
                    _ => {
                        return write_http_response(
                            &mut stream,
                            401,
                            "Unauthorized",
                            b"invalid or expired pairing PIN",
                        );
                    }
                }
            };

            let key_b64 = encode_key_b64(&shared_key);
            let Ok(guard) = db.lock() else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"db lock");
            };
            let (Ok(my_id), Ok(my_name)) =
                (guard.get_or_create_device_id(), guard.get_device_name())
            else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"db err");
            };
            if let Err(e) = guard.upsert_sync_peer(
                &req.peer_device_id,
                &req.peer_name,
                Some(&peer_addr.ip().to_string()),
                Some(req.peer_listen_port),
                Some(&key_b64),
            ) {
                return write_http_response(
                    &mut stream,
                    500,
                    "Internal Server Error",
                    e.to_string().as_bytes(),
                );
            }
            let resp = PairConfirmResponse {
                device_id: my_id,
                device_name: my_name,
                shared_key_b64: key_b64,
            };
            let bytes = serde_json::to_vec(&resp).unwrap_or_default();
            write_http_response(&mut stream, 200, "OK", &bytes)
        }
        ("POST", "/api/v1/sync/delta") => {
            let started_at = now_utc_ms();
            let Ok(in_env) = serde_json::from_slice::<EncryptedEnvelope>(&body) else {
                return write_http_response(&mut stream, 400, "Bad Request", b"invalid envelope");
            };
            let Ok(guard) = db.lock() else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"db lock");
            };
            let Ok(Some(peer)) = guard.get_sync_peer(&in_env.sender_device_id) else {
                return write_http_response(&mut stream, 401, "Unauthorized", b"unpaired device");
            };
            if !peer.is_trusted {
                return write_http_response(&mut stream, 403, "Forbidden", b"peer untrusted");
            }
            let Ok(Some(key_b64)) = guard.get_peer_shared_key_b64(&peer.peer_device_id) else {
                return write_http_response(&mut stream, 401, "Unauthorized", b"missing key");
            };
            let Ok(shared_key) = decode_key_b64(&key_b64) else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"bad key");
            };

            let plain = match decrypt_envelope(&shared_key, &in_env, now_utc_ms(), MAX_CLOCK_SKEW_MS) {
                Ok(p) => p,
                Err(e) => {
                    let err_str = e.to_string();
                    let _ = guard.record_sync_log(SyncLogEntry {
                        peer_device_id: &peer.peer_device_id,
                        started_at,
                        status: "failed",
                        items_pushed: 0,
                        items_pulled: 0,
                        conflicts_count: 0,
                        error_message: Some(&err_str),
                    });
                    return write_http_response(
                        &mut stream,
                        401,
                        "Unauthorized",
                        err_str.as_bytes(),
                    );
                }
            };

            let Ok(incoming) = serde_json::from_slice::<SyncDeltaPayload>(&plain) else {
                return write_http_response(&mut stream, 400, "Bad Request", b"invalid delta json");
            };

            // Export OUR changes BEFORE merging peer's batch so we don't echo their own rows back.
            let our_delta = match guard.export_delta_since(incoming.since_utc_ms) {
                Ok(d) => d,
                Err(e) => {
                    return write_http_response(
                        &mut stream,
                        500,
                        "Internal Server Error",
                        e.to_string().as_bytes(),
                    );
                }
            };
            let items_pushed = our_delta.total_items();

            let last_sync_at = peer.last_sync_at.unwrap_or(0);
            let stats = match guard.apply_incoming_delta(
                &incoming.delta,
                &peer.peer_device_id,
                last_sync_at,
            ) {
                Ok(s) => s,
                Err(e) => {
                    let err_str = e.to_string();
                    let _ = guard.record_sync_log(SyncLogEntry {
                        peer_device_id: &peer.peer_device_id,
                        started_at,
                        status: "failed",
                        items_pushed: 0,
                        items_pulled: 0,
                        conflicts_count: 0,
                        error_message: Some(&err_str),
                    });
                    return write_http_response(
                        &mut stream,
                        500,
                        "Internal Server Error",
                        err_str.as_bytes(),
                    );
                }
            };

            let synced_now = now_utc_ms();
            let _ = guard.update_peer_sync_watermark(
                &peer.peer_device_id,
                synced_now,
                Some(&peer_addr.ip().to_string()),
                None,
            );
            let _ = guard.record_sync_log(SyncLogEntry {
                peer_device_id: &peer.peer_device_id,
                started_at,
                status: "success",
                items_pushed,
                items_pulled: stats.applied_count,
                conflicts_count: stats.conflicts_count,
                error_message: None,
            });

            let Ok(my_id) = guard.get_or_create_device_id() else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"id err");
            };
            let resp_payload = serde_json::to_vec(&SyncDeltaPayload {
                since_utc_ms: synced_now,
                delta: our_delta,
            })
            .unwrap_or_default();

            let Ok(resp_env) = encrypt_envelope(&shared_key, &my_id, now_utc_ms(), &resp_payload)
            else {
                return write_http_response(&mut stream, 500, "Internal Server Error", b"enc err");
            };
            let bytes = serde_json::to_vec(&resp_env).unwrap_or_default();
            write_http_response(&mut stream, 200, "OK", &bytes)
        }
        _ => write_http_response(&mut stream, 404, "Not Found", b"not found"),
    }
}

fn write_http_response(
    stream: &mut TcpStream,
    code: u16,
    reason: &str,
    body: &[u8],
) -> std::io::Result<()> {
    let header = format!(
        "HTTP/1.1 {code} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(header.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

fn http_post_json(ip: IpAddr, port: u16, path: &str, body: &[u8]) -> CoreResult<(u16, Vec<u8>)> {
    let addr = SocketAddr::new(ip, port);
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(5))
        .map_err(|e| CoreError::InvalidInput(format!("cannot connect to {addr}: {e}")))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let req = format!(
        "POST {path} HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream
        .write_all(req.as_bytes())
        .and_then(|_| stream.write_all(body))
        .and_then(|_| stream.flush())
        .map_err(|e| CoreError::InvalidInput(format!("failed sending request: {e}")))?;

    let mut raw = Vec::new();
    stream
        .read_to_end(&mut raw)
        .map_err(|e| CoreError::InvalidInput(format!("failed reading response: {e}")))?;

    let sep = raw
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or_else(|| CoreError::InvalidInput("malformed HTTP response".into()))?;
    let header_str = String::from_utf8_lossy(&raw[..sep]);
    let status_code = header_str
        .lines()
        .next()
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|s| s.parse::<u16>().ok())
        .ok_or_else(|| CoreError::InvalidInput("missing HTTP status code".into()))?;

    Ok((status_code, raw[sep + 4..].to_vec()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notes::UpdateNoteInput;
    use crate::tasks::{CreateProjectInput, CreateTaskInput, TaskFilter};

    #[test]
    fn two_peers_pair_sync_bidirectionally_and_preserve_daily_note_conflict_copy() {
        let laptop_db = Arc::new(Mutex::new(Database::open_in_memory().unwrap()));
        let phone_db = Arc::new(Mutex::new(Database::open_in_memory().unwrap()));

        laptop_db.lock().unwrap().set_device_name("Windows Laptop").unwrap();
        phone_db.lock().unwrap().set_device_name("Android Phone").unwrap();

        let laptop = LanSyncServer::start(Arc::clone(&laptop_db), 0, true).unwrap();
        let phone = LanSyncServer::start(Arc::clone(&phone_db), 0, true).unwrap();

        // 1. Pair Phone -> Laptop with 6-digit PIN
        let session = laptop.start_pairing_session().unwrap();
        assert_eq!(session.pin.len(), 6);
        let paired_laptop = phone
            .pair_with_peer("127.0.0.1", laptop.listen_port(), &session.pin)
            .unwrap();
        assert_eq!(paired_laptop.peer_name, "Windows Laptop");

        // Reusing one-time PIN must fail
        assert!(phone
            .pair_with_peer("127.0.0.1", laptop.listen_port(), &session.pin)
            .is_err());

        // 2. Create data on both devices offline
        let proj = laptop_db
            .lock()
            .unwrap()
            .create_project(CreateProjectInput {
                title: "Laptop Project".into(),
                description: None,
                color_hex: None,
                icon_name: None,
                target_date: None,
            })
            .unwrap();
        laptop_db
            .lock()
            .unwrap()
            .create_task(CreateTaskInput {
                project_id: Some(proj.id.clone()),
                title: "Task from Laptop".into(),
                description: None,
                status: None,
                priority: Some(3),
                due_at: None,
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap();
        let l_note = laptop_db
            .lock()
            .unwrap()
            .get_or_create_note_for_date("2026-12-08")
            .unwrap();
        laptop_db
            .lock()
            .unwrap()
            .update_note(UpdateNoteInput {
                id: l_note.note.id,
                title: "Laptop Journal".into(),
                content: "Written on Windows".into(),
                mood: Some("good".into()),
                tags_json: "[]".into(),
            })
            .unwrap();

        phone_db
            .lock()
            .unwrap()
            .create_task(CreateTaskInput {
                project_id: None,
                title: "Task from Phone".into(),
                description: None,
                status: None,
                priority: Some(2),
                due_at: None,
                recurrence_rule: None,
                tags_json: None,
            })
            .unwrap();
        let p_note = phone_db
            .lock()
            .unwrap()
            .get_or_create_note_for_date("2026-12-08")
            .unwrap();
        phone_db
            .lock()
            .unwrap()
            .update_note(UpdateNoteInput {
                id: p_note.note.id,
                title: "Phone Journal".into(),
                content: "Written on Android offline".into(),
                mood: Some("great".into()),
                tags_json: "[]".into(),
            })
            .unwrap();

        // 3. Encrypted bidirectional sync
        let result = phone
            .sync_with_peer(&paired_laptop.peer_device_id, None, None)
            .unwrap();
        assert!(result.items_pushed >= 2);
        assert!(result.items_pulled >= 3);
        assert_eq!(result.conflicts_count, 1);

        // Both devices now have both tasks!
        let phone_tasks = phone_db
            .lock()
            .unwrap()
            .list_tasks(TaskFilter::default())
            .unwrap();
        let laptop_tasks = laptop_db
            .lock()
            .unwrap()
            .list_tasks(TaskFilter::default())
            .unwrap();
        assert_eq!(phone_tasks.len(), 2);
        assert_eq!(laptop_tasks.len(), 2);

        // Phone preserved its own primary Daily Note AND saved Laptop's version as Conflict Copy!
        let phone_notes = phone_db.lock().unwrap().list_notes(None, None).unwrap();
        assert_eq!(phone_notes.len(), 2);
        assert!(phone_notes.iter().any(|n| n.is_conflict_copy && n.title == "Laptop Journal"));
        assert!(phone_notes.iter().any(|n| !n.is_conflict_copy && n.title == "Phone Journal"));
    }
}
