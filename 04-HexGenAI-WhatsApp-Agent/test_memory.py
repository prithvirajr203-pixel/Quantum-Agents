
from app.database.connection import close_connection
from app.database.memory import (
    initialize_memory,
    save_customer,
    save_message,
    get_history,
    get_customer
)

TEST_PHONE = "TEST_CUSTOMER_001"

try:
    initialize_memory()

    save_customer(
        phone=TEST_PHONE,
        name="Test Customer",
        company="Demo Company"
    )

    save_message(
        TEST_PHONE,
        "user",
        "I need an AI chatbot."
    )

    save_message(
        TEST_PHONE,
        "assistant",
        "Thank you! We can understand your requirements."
    )

    print("\nCustomer profile:")
    print(get_customer(TEST_PHONE))

    print("\nConversation history:")
    for message in get_history(TEST_PHONE):
        print(message["role"], ":", message["content"])

finally:
    close_connection()
