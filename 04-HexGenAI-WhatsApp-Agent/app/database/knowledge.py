
import re
from datetime import datetime, timezone

from app.database.connection import database


knowledge_collection = database["website_knowledge"]


def initialize_knowledge():
    """Create indexes for website knowledge."""

    knowledge_collection.create_index(
        [("source_url", 1), ("chunk_index", 1)],
        unique=True
    )

    knowledge_collection.create_index("domain")

    print("Website knowledge collection initialized!")


def save_website_documents(documents, domain):
    """Split website content into chunks and save in MongoDB."""

    now = datetime.now(timezone.utc)

    records = []

    chunk_size = 1200
    overlap = 150

    for document in documents:

        content = document.get("content", "").strip()

        if not content:
            continue

        start = 0
        chunk_index = 0

        while start < len(content):

            chunk = content[start:start + chunk_size]

            records.append({
                "domain": domain,
                "source_url": document["url"],
                "title": document.get("title", ""),
                "content": chunk,
                "chunk_index": chunk_index,
                "created_at": now
            })

            chunk_index += 1
            start += chunk_size - overlap

    if not records:
        return 0

    # Insert new records before removing old records.
    knowledge_collection.insert_many(records)

    new_ids = [record["_id"] for record in records]

    knowledge_collection.delete_many({
        "domain": domain,
        "_id": {"$nin": new_ids}
    })

    return len(records)


def search_website_knowledge(domain, query, limit=5):
    """
    Retrieve relevant website knowledge using keyword matching.
    """

    stop_words = {
        "the", "is", "are", "am", "a", "an", "and", "or",
        "to", "for", "of", "in", "on", "with", "what",
        "how", "can", "could", "would", "do", "does",
        "i", "we", "you", "your", "my", "me", "about",
        "tell", "please", "there", "this", "that",
        "it", "its", "be", "from", "have", "has",
        "offer", "offers", "available"
    }

    query_words = {
        word
        for word in re.findall(r"[a-zA-Z0-9]+", query.lower())
        if len(word) > 1 and word not in stop_words
    }

    if not query_words:
        return []

    documents = list(
        knowledge_collection.find(
            {"domain": domain},
            {
                "_id": 0,
                "source_url": 1,
                "title": 1,
                "content": 1
            }
        )
    )

    scored_documents = []

    for document in documents:

        title = document.get("title", "").lower()
        content = document.get("content", "").lower()

        title_words = set(
            re.findall(r"[a-zA-Z0-9]+", title)
        )

        content_words = set(
            re.findall(r"[a-zA-Z0-9]+", content)
        )

        title_matches = len(query_words & title_words)
        content_matches = len(query_words & content_words)

        score = (title_matches * 3) + content_matches

        if score > 0:

            document["relevance_score"] = score

            scored_documents.append(document)

    scored_documents.sort(
        key=lambda item: item["relevance_score"],
        reverse=True
    )

    return scored_documents[:limit]


def get_all_website_knowledge(domain, limit=20):
    """Retrieve all indexed website knowledge chunks for a domain in order."""

    return list(
        knowledge_collection.find(
            {"domain": domain},
            {
                "_id": 0,
                "source_url": 1,
                "title": 1,
                "content": 1,
                "chunk_index": 1
            }
        )
        .sort([("source_url", 1), ("chunk_index", 1)])
        .limit(limit)
    )
