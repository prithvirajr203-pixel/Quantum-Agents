
import asyncio
from app.agent.brain import generate_reply


async def main():

    print("\n====================================")
    print("   HEXGENAI WHATSAPP AI AGENT")
    print("====================================")

    while True:

        message = input("\nYou: ").strip()

        if message.lower() in ["exit", "quit"]:
            print("Agent testing completed.")
            break

        if not message:
            print("Please enter a message.")
            continue

        try:
            print("\nAI is thinking...")

            response = await generate_reply(message)

            print("\nHexGenAI Agent:")
            print(response)

        except Exception as error:
            print("\nError:", error)


if __name__ == "__main__":
    asyncio.run(main())
