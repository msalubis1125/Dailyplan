use std::net::{IpAddr, Ipv4Addr};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalSubnetInterface {
    pub name: String,
    pub ip: String,
    pub netmask: String,
    pub prefix_len: u32,
    pub cidr: String,
}

/// Returns true for RFC 1918 private IPv4 ranges:
/// 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.
pub fn is_rfc1918_private(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 10 || (o[0] == 172 && (16..=31).contains(&o[1])) || (o[0] == 192 && o[1] == 168)
}

/// Strict bitwise same-subnet check: `(local_ip & netmask) == (remote_ip & netmask)`.
/// Also requires both addresses to be RFC 1918 private IPv4 addresses and non-zero mask.
pub fn is_same_private_subnet(local_ip: Ipv4Addr, netmask: Ipv4Addr, remote_ip: Ipv4Addr) -> bool {
    let mask_u32 = u32::from(netmask);
    if mask_u32 == 0 {
        return false;
    }
    if !is_rfc1918_private(local_ip) || !is_rfc1918_private(remote_ip) {
        return false;
    }
    (u32::from(local_ip) & mask_u32) == (u32::from(remote_ip) & mask_u32)
}

/// Lists all active RFC 1918 private IPv4 interfaces on this device with real subnet masks.
pub fn list_private_ipv4_interfaces() -> Vec<LocalSubnetInterface> {
    let Ok(ifaces) = if_addrs::get_if_addrs() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for iface in ifaces {
        if iface.is_loopback() {
            continue;
        }
        if let if_addrs::IfAddr::V4(v4) = iface.addr {
            if !is_rfc1918_private(v4.ip) {
                continue;
            }
            let prefix_len = u32::from(v4.netmask).count_ones();
            let network = Ipv4Addr::from(u32::from(v4.ip) & u32::from(v4.netmask));
            out.push(LocalSubnetInterface {
                name: iface.name,
                ip: v4.ip.to_string(),
                netmask: v4.netmask.to_string(),
                prefix_len,
                cidr: format!("{network}/{prefix_len}"),
            });
        }
    }
    out
}

/// Verifies whether `remote` belongs to the same private local subnet as any
/// active private IPv4 interface on this device.
pub fn is_remote_on_same_local_subnet(remote: IpAddr, allow_loopback_for_tests: bool) -> bool {
    let IpAddr::V4(remote_v4) = remote else {
        return false;
    };
    if allow_loopback_for_tests && remote_v4.is_loopback() {
        return true;
    }
    if !is_rfc1918_private(remote_v4) {
        return false;
    }
    for iface in list_private_ipv4_interfaces() {
        let Ok(local_ip) = iface.ip.parse::<Ipv4Addr>() else {
            continue;
        };
        let Ok(mask) = iface.netmask.parse::<Ipv4Addr>() else {
            continue;
        };
        if is_same_private_subnet(local_ip, mask, remote_v4) {
            return true;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bitwise_same_subnet_guard_allows_matching_and_rejects_mismatched() {
        let local = Ipv4Addr::new(192, 168, 1, 10);
        let mask24 = Ipv4Addr::new(255, 255, 255, 0);

        assert!(is_same_private_subnet(
            local,
            mask24,
            Ipv4Addr::new(192, 168, 1, 42)
        ));
        assert!(!is_same_private_subnet(
            local,
            mask24,
            Ipv4Addr::new(192, 168, 2, 42)
        ));
        // Public IP rejected even if mask were broad
        assert!(!is_same_private_subnet(
            local,
            Ipv4Addr::new(0, 0, 0, 0),
            Ipv4Addr::new(8, 8, 8, 8)
        ));
        // Loopback rejected by private subnet guard in production
        assert!(!is_same_private_subnet(
            Ipv4Addr::LOCALHOST,
            Ipv4Addr::new(255, 0, 0, 0),
            Ipv4Addr::LOCALHOST
        ));
        // 10.x /16 check
        assert!(is_same_private_subnet(
            Ipv4Addr::new(10, 42, 0, 1),
            Ipv4Addr::new(255, 255, 0, 0),
            Ipv4Addr::new(10, 42, 99, 5)
        ));
    }
}
