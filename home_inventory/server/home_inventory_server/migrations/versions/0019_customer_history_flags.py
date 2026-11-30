"""customer history flags; usernames from the old integration cleared

``history_events.customer`` and ``verification_entries.customer`` mark
entries about customer equipment when they are written, so read-only users
don't see them even after the item is permanently deleted (privacy.py).
Existing entries are marked for items that have a customer owner now, or
had one at some point (an ``owner_*`` or ``repair_*`` entry), and products
only customers have.

Usernames stored before 0.45.0 may be display names the old integration sent
as usernames, which ``admin_users``/``read_only_users`` would then match.
They are cleared once; Ingress and Home Assistant's own user list set them
again on the person's next request.  The App's own identities keep theirs.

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

# auth.SYSTEM_USER_ID, auth.INTEGRATION_USER_ID and the background workers' users.
APP_IDENTITIES = ("system", "integration", "ha_sensor", "maintenance")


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
    bind.execute(sa.text("UPDATE users SET username = NULL WHERE ha_user_id NOT IN (:a, :b, :c, :d)"),
                 dict(zip("abcd", APP_IDENTITIES, strict=True)))


def downgrade() -> None:
    # The cleared usernames are not restored: Ingress sets them again.
    with op.batch_alter_table('verification_entries', schema=None) as batch_op:
        batch_op.drop_column('customer')

    with op.batch_alter_table('history_events', schema=None) as batch_op:
        batch_op.drop_column('customer')
