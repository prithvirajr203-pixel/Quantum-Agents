
import os
import logging
from pathlib import Path

import certifi
from dotenv import load_dotenv
from pymongo import MongoClient

# Load .env from the project root
BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BASE_DIR / ".env"

load_dotenv(ENV_FILE, override=True)

logger = logging.getLogger(__name__)

MONGODB_URI = os.getenv("MONGODB_URI")

if not MONGODB_URI:
    raise ValueError("MONGODB_URI is missing from .env")

client = MongoClient(
    MONGODB_URI,
    tls=True,
    tlsCAFile=certifi.where(),
    serverSelectionTimeoutMS=15000,
    connectTimeoutMS=15000,
    socketTimeoutMS=20000,
    retryWrites=True
)

database = client["hexgenai"]


def test_connection():
    try:
        client.admin.command("ping")
        print("MongoDB Atlas connection successful!")
        print("Database: hexgenai")
        return True

    except Exception:
        logger.exception("MongoDB connection failed")
        print("MongoDB connection failed. Check Atlas network access and TLS.")
        return False


def close_connection():
    client.close()
