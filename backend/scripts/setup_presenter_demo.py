"""Prepare a fresh, disposable Supabase project and ignored presenter config."""

import argparse
import os
import secrets
import shutil
import subprocess
from getpass import getpass
from io import StringIO
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import httpx
import psycopg
from dotenv import dotenv_values
from psycopg import sql
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[2]
STACK = ROOT / ".tools" / "presenter-supabase"
EXCLUDED_SERVICES = (
    "studio,mailpit,imgproxy,edge-runtime,logflare,vector,realtime,postgres-meta"
)


def supabase(cli, *args):
    result = subprocess.run(
        [cli, *args, "--workdir", str(STACK)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode:
        raise SystemExit(
            f"Local Supabase {args[0]} failed (exit {result.returncode}). "
            "Check Docker and ports 54321–54322."
        )
    return result.stdout


def write_env(example, target, settings):
    if not settings.keys() <= dotenv_values(example).keys():
        raise SystemExit(f"Required placeholders are missing in {example.name}.")
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        for name, value in settings.items():
            stream.write(f"{name}={value}\n")


def provision(admin_url, auth_url, public_key, password, versions):
    role_password = secrets.token_urlsafe(32)
    accounts = {}
    with (
        psycopg.connect(
            admin_url.render_as_string(hide_password=False), connect_timeout=5
        ) as db,
        httpx.Client(
            base_url=auth_url, headers={"apikey": public_key}, timeout=15
        ) as auth,
    ):
        applied = {
            row[0]
            for row in db.execute(
                "SELECT version FROM supabase_migrations.schema_migrations"
            )
        }
        if (
            applied != versions
            or db.execute('SELECT count(*) FROM public."Users"').fetchone()[0]
        ):
            raise SystemExit(
                "Refusing to initialize a database outside the fresh presenter setup."
            )
        if db.execute("SELECT count(*) FROM commerce.listings").fetchone()[0]:
            raise SystemExit(
                "Refusing to initialize a database with commerce listings."
            )
        db.execute("COMMENT ON DATABASE postgres IS 'terpcop:disposable'")
        db.execute(
            sql.SQL("ALTER ROLE marketplace_api PASSWORD {}").format(
                sql.Literal(role_password)
            )
        )
        for label in ("seller", "buyer-a", "buyer-b"):
            email = f"{label}-{secrets.token_hex(5)}@example.com"
            signed_up = auth.post(
                "/auth/v1/signup", json={"email": email, "password": password}
            )
            if signed_up.status_code != 200:
                raise SystemExit(
                    f"Local Auth signup failed for {label} ({signed_up.status_code})."
                )
            user_id = UUID(signed_up.json()["user"]["id"])
            db.execute(
                'INSERT INTO public."Users" (auth_user_id, username, email) VALUES (%s,%s,%s)',
                (user_id, label, email),
            )
            accounts[label] = email
    return admin_url.set(username="marketplace_api", password=role_password), accounts


def create_photo_bucket(auth_url, storage_key):
    httpx.post(
        f"{auth_url}/storage/v1/bucket",
        headers={"apikey": storage_key, "Authorization": f"Bearer {storage_key}"},
        json={
            "id": "listing-photos",
            "name": "listing-photos",
            "public": True,
            "allowed_mime_types": ["image/jpeg"],
            "file_size_limit": 524288,
        },
        timeout=15,
    ).raise_for_status()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--supabase-cli",
        default=shutil.which("supabase"),
        help="Path to the Supabase CLI executable",
    )
    args = parser.parse_args()
    if not args.supabase_cli:
        raise SystemExit(
            "Install the Supabase CLI or pass --supabase-cli with its executable path."
        )
    backend_env = ROOT / "backend" / ".env"
    frontend_env = ROOT / "frontend" / ".env.local"
    if STACK.exists() or backend_env.exists() or frontend_env.exists():
        raise SystemExit(
            "Presenter setup requires a fresh checkout without an existing stack or local config."
        )
    password = getpass("Choose a password for the three disposable demo accounts: ")
    if len(password) < 8:
        raise SystemExit("Use at least eight characters for the local demo password.")

    STACK.mkdir(parents=True)
    supabase(args.supabase_cli, "init")
    migrations = STACK / "supabase" / "migrations"
    migrations.mkdir()
    for source, name in (
        ("catalog_disposable_baseline.sql", "20261204100000_catalog_baseline.sql"),
        ("marketplace_cloud_setup.sql", "20261204110000_marketplace_setup.sql"),
    ):
        shutil.copyfile(ROOT / "backend" / "sql" / source, migrations / name)
    for source in (ROOT / "supabase" / "migrations").glob("*.sql"):
        shutil.copyfile(source, migrations / source.name)
    versions = {path.name.split("_", 1)[0] for path in migrations.glob("*.sql")}
    supabase(args.supabase_cli, "start", "-x", EXCLUDED_SERVICES)
    config = dotenv_values(
        stream=StringIO(supabase(args.supabase_cli, "status", "-o", "env"))
    )
    admin_url = make_url(config["DB_URL"])
    auth_url = config["API_URL"]
    public_key = config.get("ANON_KEY") or config.get("PUBLISHABLE_KEY")
    if (
        admin_url.host not in {"localhost", "127.0.0.1"}
        or admin_url.port != 54322
        or admin_url.database != "postgres"
        or admin_url.username != "postgres"
        or urlsplit(auth_url).geturl()
        not in {"http://localhost:54321", "http://127.0.0.1:54321"}
        or not public_key
    ):
        raise SystemExit("Refusing credentials outside the local presenter stack.")
    app_url, accounts = provision(admin_url, auth_url, public_key, password, versions)
    storage_key = config["SERVICE_ROLE_KEY"]
    create_photo_bucket(auth_url, storage_key)
    write_env(
        backend_env.with_name(".env.example"),
        backend_env,
        {
            "DATABASE_URL": app_url.render_as_string(hide_password=False),
            "SUPABASE_URL": auth_url,
            "SUPABASE_PUBLISHABLE_KEY": public_key,
            "SUPABASE_SECRET_KEY": storage_key,
            "DEMO_PAYMENT_ENABLED": "true",
        },
    )
    write_env(
        frontend_env.with_name(".env.example"),
        frontend_env,
        {
            "VITE_DEMO_MODE": "live",
            "VITE_SUPABASE_URL": auth_url,
            "VITE_SUPABASE_PUBLISHABLE_KEY": public_key,
        },
    )
    print(
        "Marked disposable Supabase is ready. Local config was written to backend/.env and frontend/.env.local."
    )
    for role, email in accounts.items():
        print(f"{role}: {email}")


if __name__ == "__main__":
    try:
        main()
    except (httpx.HTTPError, psycopg.Error, KeyError, OSError):
        raise SystemExit(
            "Local setup failed. Check the disposable Supabase status and local file permissions."
        ) from None
