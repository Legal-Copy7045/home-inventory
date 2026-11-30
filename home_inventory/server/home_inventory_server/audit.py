"""Inventory history (audit trail).

Entries about customer equipment are marked (``HistoryEvent.customer``) when
they are written, and when an item gets a customer owner, so privacy.py can
hide them from read-only users even once the item is permanently deleted.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .auth import Actor
from .models import HistoryEvent, Item, ItemOwner, VerificationEntry

_owners = ItemOwner.__table__
_items = Item.__table__


def _plain(value: Any) -> Any:
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    return value


def snapshot(obj: Any, fields: Iterable[str]) -> dict[str, Any]:
    return {f: _plain(getattr(obj, f)) for f in fields}


def diff(before: dict[str, Any], after: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    changed = [k for k in after if before.get(k) != after.get(k)]
    return {k: before.get(k) for k in changed}, {k: after.get(k) for k in changed}


def about_customer_equipment(db: Session, entity_type: str, entity_id: int) -> bool:
    """Whether an entry about this entity is about customer equipment: an
    item with a customer owner, or a product only customers have.  Core
    tables, so the read-only filter of a contextless request never applies."""
    if entity_type not in ("item", "product"):
        return False
    if any(isinstance(o, ItemOwner) for o in db.new):
        db.flush()  # an owner set in this transaction counts
    if entity_type == "item":
        return db.scalar(select(_owners.c.item_id).where(_owners.c.item_id == entity_id)) is not None
    if entity_type == "product":
        owned = db.execute(select(_items.c.id, _owners.c.item_id).select_from(
            _items.outerjoin(_owners, _owners.c.item_id == _items.c.id)).where(_items.c.product_id == entity_id)).all()
        return bool(owned) and all(o is not None for _, o in owned)
    return False


def mark_customer(db: Session, item_id: int) -> None:
    """The item now has a customer owner: its earlier history is about customer equipment too."""
    db.flush()
    db.execute(update(HistoryEvent).where(HistoryEvent.entity_type == "item", HistoryEvent.entity_id == item_id)
               .values(customer=True).execution_options(synchronize_session=False))
    db.execute(update(VerificationEntry).where(VerificationEntry.item_id == item_id)
               .values(customer=True).execution_options(synchronize_session=False))
    product_id = db.scalar(select(_items.c.product_id).where(_items.c.id == item_id))
    if product_id is not None and about_customer_equipment(db, "product", product_id):
        db.execute(update(HistoryEvent).where(HistoryEvent.entity_type == "product", HistoryEvent.entity_id == product_id)
                   .values(customer=True).execution_options(synchronize_session=False))


def record(
    db: Session,
    actor: Actor | None,
    action: str,
    entity_type: str,
    entity_id: int,
    summary: str,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    related_containers: Iterable[int | None] = (),
) -> HistoryEvent:
    related = sorted({c for c in related_containers if c})
    ev = HistoryEvent(
        customer=about_customer_equipment(db, entity_type, entity_id),
        user_id=actor.user_id if actor else None,
        user_name=actor.name if actor else "System",
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        summary=summary,
        before={k: _plain(v) for k, v in before.items()} if before else None,
        after={k: _plain(v) for k, v in after.items()} if after else None,
        related_container_ids="," + ",".join(str(c) for c in related) + "," if related else None,
    )
    db.add(ev)
    return ev
