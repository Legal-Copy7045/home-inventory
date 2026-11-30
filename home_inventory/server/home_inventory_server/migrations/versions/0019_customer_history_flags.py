"""customer history flags

``history_events.customer`` and ``verification_entries.customer`` mark
entries about customer equipment when they are written, so read-only users
don't see them even after the item is permanently deleted (privacy.py).
Existing entries are marked for items that have a customer owner now, or
had one at some point (an ``owner_*`` or ``repair_*`` entry), and products
only customers have.  Inventory-check entries whose item was already
permanently deleted (``item_id`` NULL) are marked when their item name is the
name a marked item entry recorded (its "Permanently deleted", "belongs to
customer" or "received from" summary, or a name change).

Usernames are kept: a stored username can no longer grant a role on its own
(auth.automatic_role), only restrict one.

Revision ID: 0019
Revises: 0018
Create Date: 2026-11-30 14:11:54
"""

import sqlalchemy as sa
from alembic import op

revision = '0019'
down_revision = '0018'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('history_events', schema=None) as batch_op:
        batch_op.add_column(sa.Column('customer', sa.Boolean(), server_default='0', nullable=False))

    with op.batch_alter_table('verification_entries', schema=None) as batch_op:
        batch_op.add_column(sa.Column('customer', sa.Boolean(), server_default='0', nullable=False))

    bind = op.get_bind()
    bind.execute(sa.text(
        "UPDATE history_events SET customer = 1 WHERE entity_type = 'item' AND ("
        " entity_id IN (SELECT item_id FROM item_owners)"
        " OR entity_id IN (SELECT entity_id FROM history_events WHERE entity_type = 'item'"
        "  AND (action LIKE 'owner\\_%' ESCAPE '\\' OR action LIKE 'repair\\_%' ESCAPE '\\')))"))
    bind.execute(sa.text(
        "UPDATE history_events SET customer = 1 WHERE entity_type = 'product'"
        " AND entity_id IN (SELECT i.product_id FROM items i JOIN item_owners o ON o.item_id = i.id)"
        " AND entity_id NOT IN (SELECT i.product_id FROM items i"
        "  WHERE i.id NOT IN (SELECT item_id FROM item_owners))"))
    bind.execute(sa.text(
        "UPDATE verification_entries SET customer = 1 WHERE item_id IN (SELECT item_id FROM item_owners)"
        " OR item_id IN (SELECT entity_id FROM history_events WHERE entity_type = 'item' AND customer = 1)"))
    # Entries for items deleted before this upgrade: matched by the item name
    # the marked item entries recorded (the wording of api/admin.purge_item and
    # services/customers).
    bind.execute(sa.text(
        "UPDATE verification_entries SET customer = 1 WHERE item_id IS NULL AND item_name IN ("
        " SELECT substr(summary, length('Permanently deleted ') + 1) FROM history_events"
        "  WHERE entity_type = 'item' AND customer = 1 AND action = 'purged'"
        "  AND summary LIKE 'Permanently deleted %'"
        " UNION SELECT substr(summary, 1, instr(summary, ' belongs to customer ') - 1) FROM history_events"
        "  WHERE entity_type = 'item' AND customer = 1 AND action = 'owner_set'"
        "  AND instr(summary, ' belongs to customer ') > 1"
        " UNION SELECT substr(summary, instr(summary, ': ') + 2,"
        "  instr(summary, ' received from ') - instr(summary, ': ') - 2) FROM history_events"
        "  WHERE entity_type = 'item' AND customer = 1 AND action = 'repair_opened'"
        "  AND instr(summary, ': ') > 0 AND instr(summary, ' received from ') > instr(summary, ': ') + 2"
        " UNION SELECT json_extract(before, '$.name') FROM history_events"
        "  WHERE entity_type = 'item' AND customer = 1 AND json_valid(before)"
        "  AND json_extract(before, '$.name') IS NOT NULL"
        " UNION SELECT json_extract(after, '$.name') FROM history_events"
        "  WHERE entity_type = 'item' AND customer = 1 AND json_valid(after)"
        "  AND json_extract(after, '$.name') IS NOT NULL)"))


def downgrade() -> None:
    with op.batch_alter_table('verification_entries', schema=None) as batch_op:
        batch_op.drop_column('customer')

    with op.batch_alter_table('history_events', schema=None) as batch_op:
        batch_op.drop_column('customer')
