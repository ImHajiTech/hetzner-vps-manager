import secrets
from typing import List, Tuple
import pyotp
from app.security.passwords import hash_password, verify_password


def generate_totp_secret() -> str:
    return pyotp.random_base32()


def get_totp_provisioning_uri(secret: str, username: str, issuer: str = "Hetzner VPS Manager") -> str:
    totp = pyotp.TOTP(secret)
    return totp.provisioning_uri(name=username, issuer_name=issuer)


def verify_totp_code(secret: str, code: str) -> bool:
    cleaned = code.strip().replace(" ", "")
    if not cleaned.isdigit() or len(cleaned) != 6:
        return False
    totp = pyotp.TOTP(secret)
    return bool(totp.verify(cleaned, valid_window=1))


def generate_recovery_codes(count: int = 8) -> Tuple[List[str], List[str]]:
    """Generate human-readable recovery codes and their Argon2id hashes."""
    plain_codes: List[str] = []
    hashed_codes: List[str] = []
    for _ in range(count):
        raw = f"{secrets.token_hex(3)}-{secrets.token_hex(3)}-{secrets.token_hex(3)}".upper()
        plain_codes.append(raw)
        hashed_codes.append(hash_password(raw))
    return plain_codes, hashed_codes


def consume_recovery_code(code: str, hashed_codes: List[str]) -> Tuple[bool, List[str]]:
    cleaned = code.strip().upper()
    for idx, h in enumerate(hashed_codes):
        if verify_password(cleaned, h):
            remaining = hashed_codes[:idx] + hashed_codes[idx + 1 :]
            return True, remaining
    return False, hashed_codes
