"""Administrative CLI for bootstrapping admin users and rotating encryption master keys."""
import argparse
import getpass
import sys
from app.core.database import Base, SessionLocal, engine
from app.models.account import HetznerAccount
from app.models.admin import AdminUser
from app.security.crypto import TokenEncryptor, generate_fernet_key
from app.security.passwords import hash_password


def cmd_create_admin(args: argparse.Namespace) -> None:
    Base.metadata.create_all(bind=engine)
    username = args.username or input("Admin username: ").strip()
    display_name = args.display_name or "مدیر سیستم"
    password = args.password or getpass.getpass("Admin password (min 12 chars): ")
    if len(password) < 12:
        print("Error: Password must be at least 12 characters.", file=sys.stderr)
        sys.exit(1)

    db = SessionLocal()
    try:
        existing = db.query(AdminUser).filter(AdminUser.username == username).first()
        if existing:
            if args.update_if_exists:
                existing.password_hash = hash_password(password)
                existing.is_active = True
                db.commit()
                print(f"Updated password for existing admin '{username}'.")
                return
            print(f"Error: Admin '{username}' already exists.", file=sys.stderr)
            sys.exit(1)
        admin = AdminUser(username=username, display_name=display_name, password_hash=hash_password(password))
        db.add(admin)
        db.commit()
        print(f"Administrator '{username}' created successfully.")
    finally:
        db.close()


def cmd_generate_key(_args: argparse.Namespace) -> None:
    print(generate_fernet_key())


def cmd_rotate_master_key(_args: argparse.Namespace) -> None:
    """Re-encrypt all stored API tokens and TOTP secrets under the newest key in ENCRYPTION_MASTER_KEYS."""
    enc = TokenEncryptor()
    db = SessionLocal()
    try:
        accounts = db.query(HetznerAccount).all()
        for acc in accounts:
            acc.encrypted_api_token = enc.rotate(acc.encrypted_api_token)
        admins = db.query(AdminUser).filter(AdminUser.totp_secret_encrypted.isnot(None)).all()
        for adm in admins:
            adm.totp_secret_encrypted = enc.rotate(adm.totp_secret_encrypted)
        db.commit()
        print(f"Rotated encryption keys for {len(accounts)} accounts and {len(admins)} TOTP secrets.")
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Hetzner Cloud VPS Manager Admin CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_admin = sub.add_parser("create-admin", help="Create initial administrator")
    p_admin.add_argument("--username", required=False)
    p_admin.add_argument("--password", required=False)
    p_admin.add_argument("--display-name", default="مدیر سیستم")
    p_admin.add_argument("--update-if-exists", action="store_true")
    p_admin.set_defaults(func=cmd_create_admin)

    p_key = sub.add_parser("generate-key", help="Generate a new Fernet master encryption key")
    p_key.set_defaults(func=cmd_generate_key)

    p_rot = sub.add_parser("rotate-master-key", help="Re-encrypt secrets with newest key in ENCRYPTION_MASTER_KEYS")
    p_rot.set_defaults(func=cmd_rotate_master_key)

    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
