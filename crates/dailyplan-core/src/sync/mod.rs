pub mod crypto;
pub mod engine;
pub mod network;
pub mod transport;

pub use crypto::{
    decode_key_b64, decrypt_envelope, encode_key_b64, encrypt_envelope, generate_pairing_pin,
    generate_shared_key, EncryptedEnvelope, MAX_CLOCK_SKEW_MS,
};
pub use engine::{
    MergeStats, NoteLinkRecord, SyncDeltaBatch, SyncLogEntry, SyncLogRecord, SyncPeerRecord,
};
pub use network::{
    is_remote_on_same_local_subnet, is_rfc1918_private, is_same_private_subnet,
    list_private_ipv4_interfaces, LocalSubnetInterface,
};
pub use transport::{
    LanSyncServer, PairingSessionInfo, SyncRunResult, SyncStatusSnapshot, DEFAULT_SYNC_PORT,
};
