"""Encrypt / decrypt Instagram access tokens at rest."""
from cryptography.fernet import Fernet, InvalidToken

from .config import ENCRYPTION_KEY


class CryptoError(RuntimeError):
    pass


def _fernet() -> Fernet:
    if not ENCRYPTION_KEY:
        raise CryptoError("ENCRYPTION_KEY is not set in .env (see .env.example)")
    try:
        return Fernet(ENCRYPTION_KEY.encode())
    except Exception as e:  # bad key format
        raise CryptoError(f"ENCRYPTION_KEY is invalid: {e}") from e


def encrypt(plain: str) -> str:
    return _fernet().encrypt(plain.encode()).decode()


def decrypt(token_encrypted: str) -> str:
    try:
        return _fernet().decrypt(token_encrypted.encode()).decode()
    except InvalidToken as e:
        raise CryptoError("Stored token cannot be decrypted (ENCRYPTION_KEY changed?). User must reconnect.") from e