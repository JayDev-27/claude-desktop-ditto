#!/usr/bin/env python3
"""Refresh Explore's Three.js showcase and examples from the official site."""

import json
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import urlopen


ROOT = "https://threejs.org/"
OUTPUT = Path(__file__).resolve().parents[1] / "src/explore/three-catalog.json"
AWWWARDS = "https://www.awwwards.com/awwwards/collections/three-js/"
EXCLUDED_SHOWCASE_PROJECTS = {"https://x282665.com/games/turkish-ice-cream-3d"}


def read(path):
    with urlopen(urljoin(ROOT, path), timeout=30) as response:
        return response.read().decode("utf-8")


class Showcase(HTMLParser):
    def __init__(self):
        super().__init__()
        self.link = None
        self.projects = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a":
            self.link = attrs.get("href")
        if tag != "img" or not self.link or self.link.rstrip("/") in EXCLUDED_SHOWCASE_PROJECTS:
            return
        image = attrs.get("src", "")
        if image.startswith("files/projects/") and urlsplit(self.link).scheme in {"http", "https"}:
            self.projects.append([image.removeprefix("files/projects/"), self.link])

    def handle_endtag(self, tag):
        if tag == "a":
            self.link = None


class AwardEntries(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.model = None
        self.entries = []
        self.pages = set()
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "li" and "data-collectable-model-value" in attrs:
            self.model = json.loads(attrs["data-collectable-model-value"])
        if tag != "a":
            return
        href = attrs.get("href", "")
        if href.startswith("/awwwards/collections/three-js/?page="):
            self.pages.add(urljoin(AWWWARDS, href))
        if self.model and (
            href.startswith(("/inspiration/", "/sites/"))
            or (self.model.get("type") == "post" and href.startswith("/") and href.endswith(".html"))
        ):
            self.entries.append({
                "title": self.model.get("title") or self.model["collectableTitle"],
                "creator": (self.model.get("user") or {}).get("displayName") or "",
                "media": self.model.get("main_image") or self.model.get("collectableImage") or "",
                "url": urljoin(AWWWARDS, href),
                "tags": self.model.get("tags") or [],
            })
            self.model = None


if __name__ == "__main__":
    showcase = Showcase()
    showcase.feed(read(""))
    examples = json.loads(read("examples/files.json"))
    first = AwardEntries(read(AWWWARDS))
    with ThreadPoolExecutor() as pool:
        pages = [AwardEntries(page) for page in pool.map(read, sorted(first.pages))]
    awards = {item["url"]: item for page in [first, *pages] for item in page.entries}
    if not showcase.projects or not examples or not all(examples.values()) or any(not page.entries for page in [first, *pages]):
        raise SystemExit("A source returned an empty catalog. The local snapshot was left intact.")
    data = {"projects": showcase.projects, "examples": examples, "awards": list(awards.values())}
    OUTPUT.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(data['projects'])} showcase entries, {sum(map(len, examples.values()))} examples, {len(awards)} Awwwards entries")
