"""roles y estado de usuarios

Revision ID: d37a9923088c
Revises: 722d1f57a3be
Create Date: 2026-12-08 00:10:45.521686

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd37a9923088c'
down_revision: Union[str, Sequence[str], None] = '722d1f57a3be'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # add_column no crea el tipo enum en Postgres: hay que crearlo antes
    user_role = sa.Enum('admin', 'employee', name='user_role')
    user_role.create(op.get_bind(), checkfirst=True)

    # Los usuarios que ya existían pasan a ser empleados activos,
    # con la parte del email antes de la @ como nombre provisional
    op.add_column('users', sa.Column('full_name', sa.String(length=120), nullable=True))
    op.execute("UPDATE users SET full_name = split_part(email, '@', 1)")
    op.alter_column('users', 'full_name', nullable=False)
    op.add_column('users', sa.Column('role', user_role, server_default='employee', nullable=False))
    op.add_column('users', sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'is_active')
    op.drop_column('users', 'role')
    op.drop_column('users', 'full_name')
    sa.Enum(name='user_role').drop(op.get_bind(), checkfirst=True)
