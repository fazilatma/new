#!/usr/bin/env python3
"""Offline regression for the independent SnappShop extractor."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import snappshop_independent_extract as independent  # noqa: E402


CATEGORIES = {
    "1": {"status": True, "data": {"structure": [{
        "section_type": "plp",
        "pagination": {"total_pages": 2, "total": 3},
        "items": [
            {"product_id": "101", "title": "A", "href": "/product/snp-101"},
            # This malformed row must remain in page evidence but must not
            # create empty identities in the unique ID/URL sets.
            {"product_id": "", "title": "", "href": ""},
        ],
    }]}},
    "2": {"status": True, "data": {"structure": [{
        "section_type": "plp",
        "pagination": {"total_pages": 2, "total": 3},
        "items": [
            {"product_id": "102", "title": "B", "href": "/product/snp-102"},
            {"product_id": "103", "title": "C", "href": "/product/snp-103"},
        ],
    }]}},
}


def fake_request(url, *, method="GET", payload=None, token="", timeout=25.0):
    if "/guest/v2/token" in url:
        return 200, {"data": {"token": "fixture-token"}}
    page = str(int((payload or {}).get("skip", 0)) + 1)
    return 200, CATEGORIES[page]


original = independent.request_json
independent.request_json = fake_request
try:
    result = independent.extract(
        "https://snappshop.ir/category/fixture/",
        max_pages=2,
        timeout=1,
        pause=0,
    )
finally:
    independent.request_json = original

assert result["complete"] is True
assert result["stop_reason"] == "api_total_pages"
assert result["pages_attempted"] == 2
assert result["unique_product_count"] == 3
assert result["unique_ids"] == ["snp-101", "snp-102", "snp-103"]
assert result["unique_url_count"] == 3
assert result["pages"][0]["new_rows"] == 1
assert result["pages"][0]["validity"]["invalid_rows"] == 1
assert result["pages"][0]["rows"][1]["id"] == ""
assert result["invalid_rows"] == 1
assert "" not in result["unique_ids"]
assert "" not in result["unique_urls"]
assert result["pages"][0]["request_payload"]["page_type"] == "category"
assert result["pages"][0]["response_sha256"]
assert result["token_request"]["response_sha256"]
assert result["pages"][0]["api_total_items"] == 3

# A non-2xx page is retained as evidence and cannot claim natural completion.
def fake_http_error(url, *, method="GET", payload=None, token="", timeout=25.0):
    if "/guest/v2/token" in url:
        return 200, {"data": {"token": "fixture-token"}}
    return 503, {"error": "temporarily unavailable"}

independent.request_json = fake_http_error
try:
    failed = independent.extract(
        "https://snappshop.ir/category/fixture/",
        max_pages=2,
        timeout=1,
        pause=0,
    )
finally:
    independent.request_json = original

assert failed["complete"] is False
assert failed["natural_end"] is False
assert failed["stop_reason"] == "http_error"
assert failed["pages"][0]["http_code"] == 503
assert failed["resumable"] is True
assert failed["resume_from_page"] == 2

print("independent SnappShop extractor regression: ok")
