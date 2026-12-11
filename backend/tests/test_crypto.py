import pytest
from app.security.crypto import TokenEncryptor, generate_fernet_key, mask_api_token
from app.core.logging_config import redact_dict, redact_sensitive_text


def test_fernet_encryption_and_key_rotation():
    key1 = generate_fernet_key()
    key2 = generate_fernet_key()

    enc1 = TokenEncryptor(master_keys=[key1])
    secret = "hetzner_live_api_token_abcdef1234567890"
    ct = enc1.encrypt(secret)
    assert secret not in ct
    assert enc1.decrypt(ct) == secret

    # Rotate with key2 as primary and key1 as legacy
    enc2 = TokenEncryptor(master_keys=[key2, key1])
    assert enc2.decrypt(ct) == secret
    rotated = enc2.rotate(ct)
    assert rotated != ct
    assert enc2.decrypt(rotated) == secret

    # Now key2 alone can decrypt rotated ciphertext
    enc2_only = TokenEncryptor(master_keys=[key2])
    assert enc2_only.decrypt(rotated) == secret

    # Wrong key fails
    wrong = TokenEncryptor(master_keys=[generate_fernet_key()])
    with pytest.raises(ValueError):
        wrong.decrypt(rotated)


def test_mask_and_log_redaction():
    tok = "hc_1234567890abcdef"
    masked = mask_api_token(tok)
    assert masked.startswith("hc_1") and masked.endswith("cdef")
    assert "567890" not in masked

    text = "Authorization: Bearer hc_1234567890abcdef failed"
    redacted = redact_sensitive_text(text)
    assert "hc_1234567890abcdef" not in redacted
    assert "[REDACTED]" in redacted

    d = redact_dict({"api_token": tok, "nested": {"password": "secret"}, "name": "srv-1"})
    assert d["api_token"] == "[REDACTED]"
    assert d["nested"]["password"] == "[REDACTED]"
    assert d["name"] == "srv-1"
