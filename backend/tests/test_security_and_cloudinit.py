import pytest
from pydantic import ValidationError
from app.schemas.resources import SshKeyCreate
from app.schemas.server import CloudInitOptions
from app.services.cloud_init_service import build_cloud_init_yaml, validate_cloud_init_yaml


def test_ssh_key_rejects_private_key():
    with pytest.raises(ValidationError):
        SshKeyCreate(account_id=1, name="bad", public_key="-----BEGIN OPENSSH PRIVATE KEY-----\nabc")


def test_cloud_init_builder_keeps_ssh_hardened():
    opts = CloudInitOptions(
        enabled=True,
        update_packages=True,
        timezone="Asia/Tehran",
        hostname="edge-01",
        configure_ssh_hardening=True,
        configure_ufw=True,
        ufw_allowed_ssh_cidrs=["198.51.100.5/32"],
        configure_fail2ban=True,
        install_docker=True,
        configure_swap=True,
        swap_size_gb=2,
    )
    rendered = build_cloud_init_yaml(opts)
    assert rendered.startswith("#cloud-config")
    assert "ssh_pwauth: false" in rendered
    assert "PasswordAuthentication no" in rendered
    assert "ufw allow from 198.51.100.5/32 to any port 22 proto tcp" in rendered
    valid, errors, warnings, _keys = validate_cloud_init_yaml(rendered)
    assert valid is True
    assert errors == []


def test_cloud_init_validator_flags_invalid_yaml_and_private_keys():
    valid, errors, _w, _k = validate_cloud_init_yaml("#cloud-config\nkey: [unclosed")
    assert valid is False
    assert len(errors) > 0

    valid2, errors2, _w2, _k2 = validate_cloud_init_yaml("#cloud-config\nfoo: -----BEGIN RSA PRIVATE KEY-----")
    assert valid2 is False


def test_settings_language_validation():
    from app.schemas.resources import AppSettingsUpdate
    for lang in ("fa", "en", "ru", "zh"):
        obj = AppSettingsUpdate(language=lang)
        assert obj.language == lang
    with pytest.raises(ValidationError):
        AppSettingsUpdate(language="de")
