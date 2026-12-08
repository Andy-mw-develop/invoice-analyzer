"""Gestión de usuarios: solo administradores."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import hash_password, require_admin
from app.db import get_session
from app.models import Role, User
from app.schemas import PasswordReset, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/api/users", tags=["users"], dependencies=[Depends(require_admin)])


def _get(session: Session, user_id: uuid.UUID) -> User:
    user = session.get(User, user_id)
    if user is None:
        raise HTTPException(404, "Usuario no encontrado")
    return user


def _active_admins(session: Session) -> int:
    return session.scalar(select(func.count()).where(User.role == Role.admin, User.is_active)) or 0


@router.get("", response_model=list[UserOut])
def list_users(session: Session = Depends(get_session)) -> list[User]:
    return list(session.scalars(select(User).order_by(User.role, User.full_name)))


@router.post("", status_code=status.HTTP_201_CREATED, response_model=UserOut)
def create_user(body: UserCreate, session: Session = Depends(get_session)) -> User:
    user = User(
        full_name=body.full_name,
        email=body.email.lower(),
        role=body.role,
        password_hash=hash_password(body.password),
    )
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Ya existe un usuario con ese email") from None
    return user


@router.patch("/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    body: UserUpdate,
    session: Session = Depends(get_session),
    admin: User = Depends(require_admin),
) -> User:
    user = _get(session, user_id)

    loses_admin = user.is_admin and user.is_active and (
        (body.role is not None and body.role != Role.admin) or body.is_active is False
    )
    if loses_admin:
        if user.id == admin.id:
            raise HTTPException(400, "No puedes quitarte el rol de administrador ni desactivarte a ti mismo")
        if _active_admins(session) <= 1:
            raise HTTPException(400, "Debe quedar al menos un administrador activo")

    for field, value in body.model_dump(exclude_none=True).items():
        setattr(user, field, value)
    session.commit()
    return user


@router.put("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(user_id: uuid.UUID, body: PasswordReset, session: Session = Depends(get_session)) -> None:
    user = _get(session, user_id)
    user.password_hash = hash_password(body.password)
    session.commit()
