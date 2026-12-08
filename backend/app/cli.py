"""Comandos de administración del servidor.

Crear el primer administrador (pide la contraseña sin mostrarla):

    docker compose exec api python -m app.cli create-admin --email jefe@empresa.com --name "Ana López"

Para scripts y tests se puede pasar --password, o la variable ADMIN_PASSWORD.
"""

import argparse
import getpass
import os
import sys

from sqlalchemy import func, select

from app.auth import hash_password
from app.db import SessionLocal
from app.models import Role, User


def create_admin(email: str, name: str, password: str | None) -> int:
    email = email.strip().lower()
    password = password or os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Contraseña: ")
    if len(password) < 8:
        print("La contraseña debe tener al menos 8 caracteres", file=sys.stderr)
        return 1

    with SessionLocal() as session:
        user = session.scalar(select(User).where(func.lower(User.email) == email))
        if user:
            # Si ya existe, lo convierte en administrador activo y le pone la nueva contraseña
            user.role, user.is_active = Role.admin, True
            user.password_hash = hash_password(password)
            action = "actualizado"
        else:
            session.add(User(email=email, full_name=name, role=Role.admin, password_hash=hash_password(password)))
            action = "creado"
        session.commit()
    print(f"Administrador {action}: {email}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    admin = sub.add_parser("create-admin", help="Crea un administrador (o asciende a uno existente)")
    admin.add_argument("--email", required=True)
    admin.add_argument("--name", default="Administrador")
    admin.add_argument("--password", help="Si se omite, se pide por teclado")
    args = parser.parse_args()

    if args.command == "create-admin":
        return create_admin(args.email, args.name, args.password)
    return 1


if __name__ == "__main__":
    sys.exit(main())
