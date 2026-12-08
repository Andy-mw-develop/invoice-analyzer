import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints

from app.models import DocumentStatus, Role

Password = Annotated[str, Field(min_length=8, max_length=128)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class OwnerOut(BaseModel):
    id: uuid.UUID
    full_name: str

    model_config = {"from_attributes": True}


class DocumentOut(BaseModel):
    id: uuid.UUID
    owner: OwnerOut
    filename: str
    content_type: str
    size_bytes: int
    status: DocumentStatus
    error_message: str | None
    raw_text: str | None
    extracted: dict | None
    data: dict | None
    reviewed_at: datetime | None
    reviewed_by: OwnerOut | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# --- Autenticación ---------------------------------------------------------------


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: Password


# --- Usuarios --------------------------------------------------------------------


class UserOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: Role
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class UserCreate(BaseModel):
    full_name: Name
    email: EmailStr
    role: Role = Role.employee
    password: Password


class UserUpdate(BaseModel):
    """Todos los campos son opcionales: solo se cambia lo que se envía."""

    full_name: Name | None = None
    role: Role | None = None
    is_active: bool | None = None


class PasswordReset(BaseModel):
    password: Password
