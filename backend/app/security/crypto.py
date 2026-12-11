import base64
import hashlib
import secrets
from typing import List
from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from app.core.config import get_settings


class TokenEncryptor:
    """Authenticated symmetric encryption using MultiFernet for seamless key rotation."""

    def __init__(self, master_keys: List[str] | None = None):
        keys = master_keys if master_keys is not None else get_settings().encryption_keys_list
        if not keys:
            # Derive deterministic fallback ONLY if explicitly configured in dev/test;
            # production deployment scripts always generate a dedicated ENCRYPTION_MASTER_KEYS value.
            secret = get_settings().SECRET_KEY
            if get_settings().APP_ENV == "production" and secret.startswith("CHANGE_ME"):
                raise RuntimeError(
                    "ENCRYPTION_MASTER_KEYS must be set to a valid Fernet key in production."
                )
            derived = base64.urlsafe_b64encode(hashlib.sha256(secret.encode("utf-8")).digest())
            keys = [derived.decode("ascii")]

        fernets = [Fernet(k.encode("ascii") if isinstance(k, str) else k) for k in keys]
        self._multi = MultiFernet(fernets)

    def encrypt(self, plaintext: str) -> str:
        if not plaintext:
            raise ValueError("Cannot encrypt empty value")
        return self._multi.encrypt(plaintext.encode("utf-8")).decode("ascii")

    def decrypt(self, ciphertext: str) -> str:
        try:
            return self._multi.decrypt(ciphertext.encode("ascii")).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError("Failed to decrypt secret: invalid token or wrong master key") from exc

    def rotate(self, ciphertext: str) -> str:
        """Re-encrypt ciphertext under the newest primary key in MultiFernet."""
        try:
            return self._multi.rotate(ciphertext.encode("ascii")).decode("ascii")
        except InvalidToken as exc:
            raise ValueError("Failed to rotate secret: invalid token") from exc


def generate_fernet_key() -> str:
    return Fernet.generate_key().decode("ascii")


def hash_token_sha256(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def mask_api_token(token: str) -> str:
    """Return a non-sensitive masked display string; never reveals usable secret material."""
    if not token or len(token) < 8:
        return "••••••••"
    return f"{token[:4]}••••••••{token[-4:]}"


def generate_secure_token(nbytes: int = 48) -> str:
    return secrets.token_urlsafe(nbytes)
