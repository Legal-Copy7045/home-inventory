"""Possible duplicate products, and merging two into one.

Quick photos and shelf scans make near-duplicates ("Drill" and "Cordless
drill", the same barcode added twice).  :func:`find` suggests pairs; the
user decides.  :func:`merge` moves everything from one product onto the
other - every holding, photo, shop link, restock setting and shopping-list
line - fills the kept product's blank details from the other, and then
deletes the merged product.  Holdings (items) are kept separate: they may
be in different places.

A pair the user marks "not a duplicate" is remembered and not suggested
again.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, datetime
from itertools import combinations
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .. import audit
from ..auth import Actor
from ..models import (
    Attachment,
    AttachmentKind,
    Item,
    Product,
    ProductSource,
    ReplenishmentProfile,
    Setting,
    ShoppingListItem,
)
from .scans import _norm, similarity

DISMISSED_KEY = "duplicates_dismissed"
FILL_FIELDS = ("description", "category_id", "manufacturer", "model_number", "gtin", "barcode", "sku", "url",
               "min_quantity", "catalog_metadata")


class MergeError(ValueError):
    pass


def _dismissed(db: Session) -> set[str]:
    s = db.get(Setting, DISMISSED_KEY)
    return set(s.value or []) if s else set()


def _key(a: int, b: int) -> str:
    return f"{min(a, b)}-{max(a, b)}"


def dismiss(db: Session, a: int, b: int) -> None:
    s = db.get(Setting, DISMISSED_KEY)
    keys = _dismissed(db) | {_key(a, b)}
    if s is None:
        db.add(Setting(key=DISMISSED_KEY, value=sorted(keys)))
    else:
        s.value = sorted(keys)


def photo_hash(data: bytes) -> int | None:
    """A 64-bit difference hash: the same photo (or near enough) gives the
    same bits, whatever its size or compression."""
    import io

    from PIL import Image, ImageOps

    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    except Exception:  # noqa: BLE001 - not a readable image: no hash
        return None
    px = list(img.getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | (1 if px[row * 9 + col] > px[row * 9 + col + 1] else 0)
    return bits


def _photo_hashes(db: Session, media, products: list[Product], cache_path) -> dict[int, tuple[int, int]]:
    """{product id: (attachment id, hash)} for products whose items have a photo.
    Hashes are kept in a small JSON file so each photo is read once."""
    import json

    try:
        cache = {int(k): v for k, v in json.loads(cache_path.read_text()).items()} if cache_path.exists() else {}
    except (OSError, ValueError):
        cache = {}
    ids = {p.id for p in products}
    rows = db.execute(select(Item.product_id, Attachment.id, Attachment.thumb_path, Attachment.stored_path)
                      .join(Attachment, Attachment.id == Item.primary_photo_id)
                      .where(Item.deleted_at.is_(None), Item.product_id.in_(ids))).all()
    out: dict[int, tuple[int, int]] = {}
    changed = False
    for pid, att_id, thumb, stored in rows:
        if pid in out:
            continue
        h = cache.get(att_id)
        if h is None:
            try:
                h = photo_hash(media.read(thumb or stored))
            except OSError:
                h = None
            cache[att_id] = h
            changed = True
        if h is not None:
            out[pid] = (att_id, h)
    if changed:
        try:
            cache_path.write_text(json.dumps({str(k): v for k, v in cache.items()}))
        except OSError:
            pass
    return out


def find(db: Session, threshold: float = 0.8, limit: int = 100, media=None, data_dir=None) -> list[dict[str, Any]]:
    products = list(db.scalars(select(Product).where(Product.deleted_at.is_(None))))
    holdings = defaultdict(int)
    for pid, qty in db.execute(select(Item.product_id, Item.quantity).where(Item.deleted_at.is_(None))):
        holdings[pid] += qty
    # Only products someone still holds are worth merging.
    products = [p for p in products if p.id in holdings]
    skip = _dismissed(db)
    found: dict[str, dict[str, Any]] = {}

    def add(a: Product, b: Product, score: float, reason: str) -> None:
        k = _key(a.id, b.id)
        if k in skip or (k in found and found[k]["score"] >= score):
            return
        first, second = (a, b) if a.id < b.id else (b, a)
        found[k] = {"key": k, "score": round(score, 2), "reason": reason,
                    "products": [_brief(first, holdings[first.id]), _brief(second, holdings[second.id])]}

    # Same barcode / model: certain.  Name similarity: compared within
    # buckets of the same first word so this stays quick on big inventories.
    by_code: dict[str, list[Product]] = defaultdict(list)
    by_model: dict[str, list[Product]] = defaultdict(list)
    by_word: dict[str, list[Product]] = defaultdict(list)
    for p in products:
        if p.gtin or p.barcode:
            by_code[p.gtin or p.barcode].append(p)
        if p.model_number and p.manufacturer:
            by_model[f"{_norm(p.manufacturer)}|{_norm(p.model_number)}"].append(p)
        words = _norm(p.name).split()
        for w in {words[0], words[-1]} if words else set():
            by_word[w].append(p)
    for group in by_code.values():
        for a, b in combinations(group, 2):
            add(a, b, 1.0, "Same barcode")
    for group in by_model.values():
        for a, b in combinations(group, 2):
            add(a, b, 0.99, "Same maker and model")
    for group in by_word.values():
        if len(group) > 300:
            continue  # a very common word ("set", "box"): not a useful bucket
        for a, b in combinations(group, 2):
            s = similarity(a.name, b.name)
            if s >= threshold and not (a.model_number and b.model_number and _norm(a.model_number) != _norm(b.model_number)):
                add(a, b, s, "Similar name")
    # Photos that look the same ("Black hard case" and "DeWalt case"),
    # whatever the names say.  Not two records sharing one photo.
    if media is not None and data_dir is not None and len(products) <= 5000:
        from pathlib import Path

        hashes = _photo_hashes(db, media, products, Path(data_dir) / "photo_hashes.json")
        by_id = {p.id: p for p in products}
        items = list(hashes.items())
        for i, (pa, (aa, ha)) in enumerate(items):
            for pb, (ab, hb) in items[i + 1:]:
                if aa == ab:
                    continue
                dist = bin(ha ^ hb).count("1")
                if dist <= 6:
                    add(by_id[pa], by_id[pb], round(0.95 - dist * 0.02, 2), "Photos look the same")
    out = sorted(found.values(), key=lambda d: -d["score"])[:limit]
    for pair in out:  # photos only for the pairs shown
        for brief in pair["products"]:
            brief["photos"] = _photos(db, db.get(Product, brief["id"]))
    return out


def _photos(db: Session, p: Product, limit: int = 6) -> list[dict[str, Any]]:
    """Photos to compare a pair by: each holding's main photo, then the
    product's own photos."""
    from .inventory import attachment_out

    ids: list[int] = []
    for pid in db.scalars(select(Item.primary_photo_id).where(Item.product_id == p.id, Item.deleted_at.is_(None),
                                                              Item.primary_photo_id.is_not(None)).order_by(Item.id)):
        if pid not in ids:
            ids.append(pid)
    for aid in db.scalars(select(Attachment.id).where(Attachment.product_id == p.id, Attachment.kind == AttachmentKind.photo)
                          .order_by(Attachment.id)):
        if aid not in ids:
            ids.append(aid)
    return [attachment_out(db.get(Attachment, i)) for i in ids[:limit] if db.get(Attachment, i) is not None]


def _brief(p: Product, qty: int) -> dict[str, Any]:
    return {"id": p.id, "name": p.name, "manufacturer": p.manufacturer, "model_number": p.model_number,
            "category": p.category.name if p.category else None, "barcode": p.barcode, "quantity": qty,
            "needs_details": p.identification_status.value == "pending", "photos": []}


QUANTITY_MODES = ("separate", "sum", "same")


def _busy(db: Session, item: Item) -> str | None:
    """Why this holding can't be folded into another record (something else
    refers to it), or None."""
    from ..models import EquipmentProfile, ItemOwner, ItemRelation, KitMember, Loan, StockReservation, Tag

    if item.status.value in ("on_loan", "in_use", "temporarily_relocated", "missing"):
        return f"it's {item.status.value.replace('_', ' ')}"
    checks = (
        (EquipmentProfile, EquipmentProfile.item_id == item.id, "it's managed equipment"),
        (ItemOwner, ItemOwner.item_id == item.id, "it belongs to a customer"),
        (Loan, (Loan.item_id == item.id) & Loan.returned_at.is_(None), "it's lent out"),
        (StockReservation, (StockReservation.item_id == item.id) & StockReservation.released_at.is_(None)
         & StockReservation.consumed_at.is_(None), "some of it is reserved for a repair"),
        (Tag, (Tag.target_type == "item") & (Tag.target_id == item.id), "it has an NFC tag"),
        (KitMember, KitMember.item_id == item.id, "it's in a kit"),
        (ItemRelation, (ItemRelation.from_item_id == item.id) | (ItemRelation.to_item_id == item.id),
         "it's linked to other items"),
    )
    for model, cond, why in checks:
        if db.scalar(select(model).where(cond).limit(1)) is not None:
            return why
    return None


def _combine(db: Session, actor: Actor, product: Product, mode: str, ids: set[int]) -> dict[str, Any]:
    """Fold holdings of ``product`` kept in the same place into one record:
    ``sum`` adds the quantities (two boxes of screws), ``same`` keeps the
    larger one (the same thing recorded twice).  Only holdings involved in
    this merge (``ids``) are folded, and never one something else refers to."""
    combined, kept_apart = [], []
    places: dict[tuple, list[Item]] = {}
    for it in db.scalars(select(Item).where(Item.product_id == product.id, Item.deleted_at.is_(None)).order_by(Item.id)):
        places.setdefault((it.container_id, it.location_id, it.label or ""), []).append(it)
    for group in places.values():
        if len(group) < 2 or not any(i.id in ids for i in group):
            continue
        free = []
        for it in group:
            why = _busy(db, it)
            if why:
                kept_apart.append({"item_id": it.id, "why": why})
            else:
                free.append(it)
        if len(free) < 2:
            continue
        survivor, rest = free[0], free[1:]
        before = survivor.quantity
        total = sum(i.quantity for i in free) if mode == "sum" else max(i.quantity for i in free)
        for it in rest:
            db.execute(update(Attachment).where(Attachment.item_id == it.id).values(item_id=survivor.id))
            if survivor.primary_photo_id is None and it.primary_photo_id is not None:
                survivor.primary_photo_id = it.primary_photo_id
            for f in ("serial_number", "notes", "purchase_price", "purchase_date", "retailer", "warranty_expires", "expires_on"):
                if getattr(survivor, f) in (None, "") and getattr(it, f) not in (None, ""):
                    setattr(survivor, f, getattr(it, f))
            it.primary_photo_id = None
            it.deleted_at = datetime.now(UTC)
        survivor.quantity = total
        combined.append({"item_id": survivor.id, "records": len(free), "quantity_before": before, "quantity": total})
        audit.record(db, actor, "items_combined", "item", survivor.id,
                     f"{product.name}: {len(free)} records in one place combined "
                     f"({'quantities added' if mode == 'sum' else 'the same thing recorded twice'}), now {total}")
    return {"combined": combined, "kept_apart": kept_apart}


def _repoint_parts(db: Session, keep: Product, other: Product) -> None:
    """Maintenance parts, fitments and part links that name ``other`` now name ``keep``. One that ``keep`` already
    has (or that would link it to itself) goes instead."""
    from ..models import PartFitment, ProductLink, TaskPart

    db.execute(update(TaskPart).where(TaskPart.product_id == other.id).values(product_id=keep.id))
    for model, a, b, same in ((PartFitment, "equipment_product_id", "part_product_id", "role"),
                              (ProductLink, "product_id", "target_id", "kind")):
        ca, cb = getattr(model, a), getattr(model, b)
        rows = db.scalars(select(model).where((ca == other.id) | (cb == other.id)).order_by(model.id)).all()
        for row in rows:
            na, nb = (keep.id if v == other.id else v for v in (getattr(row, a), getattr(row, b)))
            twin = db.scalar(select(model).where(ca == na, cb == nb, getattr(model, same) == getattr(row, same)))
            if na == nb or twin is not None:
                if twin is not None and na != nb and row.status == "confirmed":
                    twin.status = "confirmed"
                db.delete(row)
            else:
                setattr(row, a, na)
                setattr(row, b, nb)
            db.flush()


def merge(db: Session, actor: Actor, keep: Product, other: Product, quantities: str = "separate") -> dict[str, Any]:
    if keep.id == other.id:
        raise MergeError("Choose two different products")
    if keep.deleted_at is not None or other.deleted_at is not None:
        raise MergeError("Product not found")
    moved_items = list(db.scalars(select(Item.id).where(Item.product_id == other.id)))
    db.execute(update(Item).where(Item.product_id == other.id).values(product_id=keep.id))
    db.execute(update(Attachment).where(Attachment.product_id == other.id).values(product_id=keep.id))
    db.execute(update(ProductSource).where(ProductSource.product_id == other.id).values(product_id=keep.id))
    db.execute(update(ShoppingListItem).where(ShoppingListItem.product_id == other.id).values(product_id=keep.id))
    _repoint_parts(db, keep, other)
    # One restock setting per product: keep the kept product's, else adopt the other's.
    theirs = db.scalar(select(ReplenishmentProfile).where(ReplenishmentProfile.product_id == other.id))
    if theirs is not None:
        if db.scalar(select(ReplenishmentProfile.id).where(ReplenishmentProfile.product_id == keep.id)) is None:
            theirs.product_id = keep.id
        else:
            db.delete(theirs)
    filled = []
    for f in FILL_FIELDS:
        if getattr(keep, f) in (None, "", []) and getattr(other, f) not in (None, "", []):
            setattr(keep, f, getattr(other, f))
            filled.append(f)
    if keep.identification_status.value == "pending" and other.identification_status.value != "pending":
        keep.identification_status = other.identification_status
        if keep.name == "Item to identify":
            keep.name = other.name
    other.deleted_at = datetime.now(UTC)
    db.flush()
    folded = {"combined": [], "kept_apart": []}
    if quantities in ("sum", "same"):
        involved = set(moved_items)
        folded = _combine(db, actor, keep, quantities, involved)
        db.flush()
    db.expire_all()
    audit.record(db, actor, "products_merged", "product", keep.id,
                 f"Merged “{other.name}” into “{keep.name}” ({len(moved_items)} holding{'s' if len(moved_items) != 1 else ''} moved)",
                 after={"merged_product_id": other.id, "items": moved_items, "filled": filled})
    return {"kept": keep.id, "merged": other.id, "items_moved": moved_items, "filled": filled, **folded}
