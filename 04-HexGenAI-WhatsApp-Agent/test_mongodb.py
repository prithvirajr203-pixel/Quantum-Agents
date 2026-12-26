
from app.database.connection import test_connection, close_connection

if __name__ == "__main__":
    try:
        test_connection()
    finally:
        close_connection()
