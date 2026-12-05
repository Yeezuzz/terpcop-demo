from functools import lru_cache
from uuid import UUID

from fastapi import FastAPI, Header
from pydantic import BaseModel, ConfigDict, Field

from commerce import Commerce, engine

app = FastAPI(telemetry={"logs": False})


@app.get("/")
def main():
    return {"message": "Hello World"}


@lru_cache
def service():
    return Commerce(engine())


class Bid(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount_cents: int = Field(strict=True, ge=1, le=2147483647)


@app.get("/auctions/{listing_id}")
def auction(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().read(listing_id, authorization)


@app.post("/auctions/{listing_id}/bids")
def bid(listing_id: UUID, body: Bid, authorization: str | None = Header(default=None)):
    return service().bid(listing_id, body.amount_cents, authorization)


@app.post("/auctions/{listing_id}/finalize")
def finalize(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().finalize(listing_id, authorization)


@app.post("/listings/{listing_id}/buy")
def buy(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().acquire(listing_id, False, authorization)


@app.post("/listings/{listing_id}/claim")
def claim(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().acquire(listing_id, True, authorization)


@app.get("/purchases/{purchase_id}")
def purchase(purchase_id: UUID, authorization: str | None = Header(default=None)):
    return service().checkout(purchase_id, authorization)


@app.get("/listings/{listing_id}/pickup")
def pickup(listing_id: UUID, authorization: str | None = Header(default=None)):
    return service().pickup(listing_id, authorization)


@app.post("/purchases/{purchase_id}/checkout")
def checkout(purchase_id: UUID, authorization: str | None = Header(default=None)):
    return service().checkout(purchase_id, authorization, submit=True)
