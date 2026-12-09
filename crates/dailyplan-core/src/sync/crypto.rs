use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::{Deserialize, Serialize};

use crate::db::{CoreError, CoreResult};

pub const MAX_CLOCK_SKEW_MS: i64 = 60_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncryptedEnvelope {
    pub sender_device_id: String,
    pub timestamp_ms: i64,
    pub nonce_b64: String,
    pub ciphertext_b64: String,
}

pub fn generate_shared_key() -> CoreResult<[u8; 32]> {
    let mut key = [0u8; 32];
    getrandom::getrandom(&mut key)
        .map_err(|e| CoreError::InvalidInput(format!("OS CSPRNG error: {e}")))?;
    Ok(key)
}

pub fn encode_key_b64(key: &[u8; 32]) -> String {
    B64.encode(key)
}

pub fn decode_key_b64(encoded: &str) -> CoreResult<[u8; 32]> {
    let bytes = B64
        .decode(encoded.trim())
        .map_err(|e| CoreError::InvalidInput(format!("invalid base64 key: {e}")))?;
    bytes
        .try_into()
        .map_err(|_| CoreError::InvalidInput("shared key must be 32 bytes".to_string()))
}

pub fn generate_pairing_pin() -> CoreResult<String> {
    let mut buf = [0u8; 4];
    getrandom::getrandom(&mut buf)
        .map_err(|e| CoreError::InvalidInput(format!("OS CSPRNG error: {e}")))?;
    let val = u32::from_be_bytes(buf) % 1_000_000;
    Ok(format!("{val:06}"))
}

fn build_aad(sender_device_id: &str, timestamp_ms: i64) -> Vec<u8> {
    format!("dailyplan:v1:{sender_device_id}:{timestamp_ms}").into_bytes()
}

/// Encrypts `plaintext` with AES-256-GCM using a fresh 96-bit OS-random nonce
/// and binds `sender_device_id` + `timestamp_ms` as Associated Authenticated Data (AAD).
pub fn encrypt_envelope(
    key: &[u8; 32],
    sender_device_id: &str,
    timestamp_ms: i64,
    plaintext: &[u8],
) -> CoreResult<EncryptedEnvelope> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| CoreError::InvalidInput(format!("cipher init failed: {e}")))?;
    let mut nonce_bytes = [0u8; 12];
    getrandom::getrandom(&mut nonce_bytes)
        .map_err(|e| CoreError::InvalidInput(format!("nonce rng failed: {e}")))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let aad = build_aad(sender_device_id, timestamp_ms);

    let ciphertext = cipher
        .encrypt(nonce, Payload { msg: plaintext, aad: &aad })
        .map_err(|_| CoreError::InvalidInput("encryption failed".to_string()))?;

    Ok(EncryptedEnvelope {
        sender_device_id: sender_device_id.to_string(),
        timestamp_ms,
        nonce_b64: B64.encode(nonce_bytes),
        ciphertext_b64: B64.encode(ciphertext),
    })
}

/// Verifies clock skew (<= `max_skew_ms`) and decrypts an AES-256-GCM envelope.
pub fn decrypt_envelope(
    key: &[u8; 32],
    envelope: &EncryptedEnvelope,
    now_ms: i64,
    max_skew_ms: i64,
) -> CoreResult<Vec<u8>> {
    let skew = (now_ms - envelope.timestamp_ms).abs();
    if skew > max_skew_ms {
        return Err(CoreError::InvalidInput(format!(
            "clock skew too large ({}s > {}s); please sync device clocks",
            skew / 1000,
            max_skew_ms / 1000
        )));
    }

    let nonce_bytes = B64
        .decode(&envelope.nonce_b64)
        .map_err(|_| CoreError::InvalidInput("invalid nonce encoding".to_string()))?;
    if nonce_bytes.len() != 12 {
        return Err(CoreError::InvalidInput("invalid nonce length".to_string()));
    }
    let ciphertext = B64
        .decode(&envelope.ciphertext_b64)
        .map_err(|_| CoreError::InvalidInput("invalid ciphertext encoding".to_string()))?;

    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| CoreError::InvalidInput(format!("cipher init failed: {e}")))?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let aad = build_aad(&envelope.sender_device_id, envelope.timestamp_ms);

    cipher
        .decrypt(nonce, Payload { msg: &ciphertext, aad: &aad })
        .map_err(|_| {
            CoreError::InvalidInput(
                "authentication failed: invalid key or tampered payload".to_string(),
            )
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aes_256_gcm_roundtrip_tamper_and_skew_checks() {
        let key = generate_shared_key().unwrap();
        let now = 1_765_184_400_000_i64;
        let msg = br#"{"hello":"lan-sync"}"#;

        let env = encrypt_envelope(&key, "dev-a", now, msg).unwrap();
        let dec = decrypt_envelope(&key, &env, now + 5_000, MAX_CLOCK_SKEW_MS).unwrap();
        assert_eq!(dec, msg);

        // Wrong key rejected
        let wrong_key = generate_shared_key().unwrap();
        assert!(decrypt_envelope(&wrong_key, &env, now, MAX_CLOCK_SKEW_MS).is_err());

        // Tampered sender_device_id (AAD mismatch) rejected
        let mut tampered = env.clone();
        tampered.sender_device_id = "dev-evil".into();
        assert!(decrypt_envelope(&key, &tampered, now, MAX_CLOCK_SKEW_MS).is_err());

        // Clock skew > 60s rejected
        assert!(decrypt_envelope(&key, &env, now + 120_000, MAX_CLOCK_SKEW_MS).is_err());
    }
}
