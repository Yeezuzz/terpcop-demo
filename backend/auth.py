import asyncio
import json
import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from uuid import UUID

import httpx
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from supabase import create_client
from supabase.client import Client, ClientOptions
from supabase_auth.errors import (
    AuthApiError,
    AuthError,
    AuthInvalidJwtError,
    AuthRetryableError,
)

from database import get_session

logger = logging.getLogger(__name__)
bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedProfile:
    auth_user_id: UUID
    profile_id: int


@dataclass(frozen=True)
class VerifiedAuthIdentity:
    auth_user_id: UUID
    email: str


@lru_cache(maxsize=1)
def get_supabase_client() -> Client:
    supabase_url = os.getenv("SUPABASE_URL")
    publishable_key = os.getenv("SUPABASE_PUBLISHABLE_KEY")
    if not supabase_url or not publishable_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase Auth is not configured",
        )
    return create_client(
        supabase_url,
        publishable_key,
        options=ClientOptions(auto_refresh_token=False, persist_session=False),
    )


async def _verified_claims(
    credentials: HTTPAuthorizationCredentials | None,
) -> dict:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer token required")

    client = get_supabase_client()
    try:
        response = await asyncio.to_thread(
            client.auth.get_claims,
            credentials.credentials,
        )
    except (AuthInvalidJwtError, AuthApiError, jwt.InvalidTokenError) as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired bearer token") from exc
    except (AuthRetryableError, httpx.HTTPError, AuthError) as exc:
        logger.warning("Supabase Auth could not verify a bearer token: %s", exc)
        raise HTTPException(status_code=503, detail="Supabase Auth unavailable") from exc
    except Exception as exc:
        logger.exception("Unexpected error while validating a bearer token")
        raise HTTPException(status_code=503, detail="Supabase Auth unavailable") from exc

    claims = response.claims if response is not None else None
    if not claims:
        raise HTTPException(status_code=401, detail="Bearer token has no valid claims")
    return claims


async def get_verified_auth_user_id(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> UUID:
    claims = await _verified_claims(credentials)
    subject = claims.get("sub")
    try:
        return UUID(subject)
    except (TypeError, ValueError, AttributeError) as exc:
        raise HTTPException(status_code=401, detail="Bearer token has no valid user identity") from exc


async def get_verified_auth_identity(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> VerifiedAuthIdentity:
    claims = await _verified_claims(credentials)
    try:
        auth_user_id = UUID(claims.get("sub"))
        email = claims.get("email")
        if not isinstance(email, str) or not email.strip():
            raise ValueError("verified email claim is missing")
        return VerifiedAuthIdentity(auth_user_id=auth_user_id, email=email.strip())
    except (TypeError, ValueError, AttributeError) as exc:
        raise HTTPException(
            status_code=401,
            detail="Bearer token has no valid user identity and email",
        ) from exc


async def get_current_profile(
    auth_user_id: UUID = Depends(get_verified_auth_user_id),
    session: AsyncSession = Depends(get_session),
) -> AuthenticatedProfile:
    claims = json.dumps({"sub": str(auth_user_id)})
    try:
        await session.execute(
            text("SELECT set_config('request.jwt.claims', :claims, true)"),
            {"claims": claims},
        )
        result = await session.execute(
            text(
                'SELECT id, deactivated_at FROM public."Users" '
                'WHERE auth_user_id = :auth_user_id'
            ),
            {"auth_user_id": str(auth_user_id)},
        )
    except OperationalError as exc:
        logger.exception("Database unavailable while resolving the authenticated profile")
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    except SQLAlchemyError as exc:
        logger.exception("Database error while resolving the authenticated profile")
        raise HTTPException(status_code=500, detail="Could not resolve authenticated profile") from exc

    row = result.mappings().first()
    if row is None:
        raise HTTPException(status_code=403, detail="No marketplace profile is linked to this account")
    if row["deactivated_at"] is not None:
        raise HTTPException(status_code=403, detail="Marketplace profile is deactivated")
    return AuthenticatedProfile(auth_user_id=auth_user_id, profile_id=row["id"])
