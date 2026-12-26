
import ipaddress
import logging
import socket
from urllib.parse import urljoin, urlparse, urldefrag

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

MAX_PAGES = 30
TIMEOUT = 20

SKIP_EXTENSIONS = (
    ".pdf", ".jpg", ".jpeg", ".png", ".gif",
    ".svg", ".webp", ".zip", ".doc", ".docx",
    ".xls", ".xlsx", ".mp4", ".mp3"
)


def validate_public_url(url):
    """Allow only public HTTP/HTTPS website URLs."""

    parsed = urlparse(url)

    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only HTTP and HTTPS URLs are allowed.")

    if not parsed.hostname:
        raise ValueError("Invalid website URL.")

    hostname = parsed.hostname.lower()

    if hostname == "localhost" or hostname.endswith(".localhost"):
        raise ValueError("Local websites are not allowed.")

    try:
        addresses = socket.getaddrinfo(hostname, None)

        for address in addresses:
            ip = ipaddress.ip_address(address[4][0])

            if not ip.is_global:
                raise ValueError("Private or local IP addresses are not allowed.")

    except socket.gaierror:
        raise ValueError("Website domain could not be resolved.")

    return parsed


def normalize_url(url):
    url, _ = urldefrag(url)
    parsed = urlparse(url)

    return parsed._replace(
        query="",
        fragment=""
    ).geturl().rstrip("/")


def is_html_url(url):
    path = urlparse(url).path.lower()
    return not path.endswith(SKIP_EXTENSIONS)


def extract_page(html, url):
    soup = BeautifulSoup(html, "html.parser")

    for element in soup([
        "script", "style", "noscript", "svg",
        "nav", "footer", "header", "iframe"
    ]):
        element.decompose()

    title = ""

    if soup.title:
        title = soup.title.get_text(" ", strip=True)

    main = soup.find("main") or soup.find("article") or soup.body

    if main:
        content = main.get_text(" ", strip=True)
    else:
        content = soup.get_text(" ", strip=True)

    content = " ".join(content.split())

    return {
        "url": url,
        "title": title,
        "content": content
    }


async def crawl_website(start_url, max_pages=MAX_PAGES):
    """Crawl public HTML pages on the starting website."""

    parsed_start = validate_public_url(start_url)

    base_domain = parsed_start.hostname.lower()
    start_url = normalize_url(start_url)

    visited = set()
    pending = [start_url]
    documents = []

    headers = {
        "User-Agent": "HexGenAI-WebsiteKnowledgeBot/1.0"
    }

    async with httpx.AsyncClient(
        timeout=TIMEOUT,
        follow_redirects=True,
        headers=headers
    ) as client:

        while pending and len(visited) < max_pages:

            current_url = normalize_url(pending.pop(0))

            if current_url in visited:
                continue

            parsed = urlparse(current_url)

            if parsed.hostname.lower() != base_domain:
                continue

            if not is_html_url(current_url):
                continue

            visited.add(current_url)

            try:
                validate_public_url(current_url)

                response = await client.get(current_url)
                response.raise_for_status()

                final_url = normalize_url(str(response.url))
                final_parsed = urlparse(final_url)

                if final_parsed.hostname.lower() != base_domain:
                    continue

                content_type = response.headers.get(
                    "content-type", ""
                ).lower()

                if "text/html" not in content_type:
                    continue

                page = extract_page(
                    response.text,
                    final_url
                )

                if len(page["content"]) >= 100:
                    documents.append(page)

                soup = BeautifulSoup(
                    response.text,
                    "html.parser"
                )

                for link in soup.find_all("a", href=True):

                    absolute_url = normalize_url(
                        urljoin(final_url, link["href"])
                    )

                    link_parsed = urlparse(absolute_url)

                    if (
                        link_parsed.hostname
                        and link_parsed.hostname.lower() == base_domain
                        and is_html_url(absolute_url)
                        and absolute_url not in visited
                        and absolute_url not in pending
                    ):
                        pending.append(absolute_url)

                logger.info("Crawled website page: %s", final_url)

            except Exception as exc:
                logger.warning(
                    "Could not crawl %s: %s",
                    current_url,
                    exc
                )

    return documents
