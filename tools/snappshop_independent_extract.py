#!/usr/bin/env python3
"""Independent SnappShop catalogue extractor.

This deliberately does not import scraper4.php, call the VM diagnostic route,
or use Jina/fallback HTML. It talks to the public SnappShop API directly and
writes every attempted page URL, request payload, response digest, and the
complete unique product URL/ID sets. It is intended for an external baseline
comparison, not for production jobs.

Example:
  python3 tools/snappshop_independent_extract.py \
    'https://snappshop.ir/category/fragrances-perfumes/' \
    --pages 84 --output /tmp/snappshop-fragrances-independent.json
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from typing import Any
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

API_ROOT = "https://apix.snappshop.ir"
API_QUERY = {"lat": "35.77331", "lng": "41.418591"}
USER_AGENT = "s4-independent-catalogue-baseline/1.1"


class ApiRequestError(RuntimeError):
    """An API transport/decoding failure retaining the HTTP status when known."""

    def __init__(self, message: str, code: int = 0) -> None:
        super().__init__(message)
        self.code = code


def response_digest(body: Any) -> str:
    """Digest the decoded response deterministically without retaining secrets."""
    return hashlib.sha256(
        json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def request_json(url: str, *, method: str = "GET", payload: dict[str, Any] | None = None,
                 token: str = "", timeout: float = 25.0) -> tuple[int, dict[str, Any]]:
    body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7",
        "Origin": "https://snappshop.ir",
        "Referer": "https://snappshop.ir/",
        "X-Origin": "https://snappshop.ir",
        "s-device": "DESKTOP",
        "s-device-source": "shop",
        "User-Agent": USER_AGENT,
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = Request(url, data=body, headers=headers, method=method)
    code = 0
    try:
        with urlopen(req, timeout=timeout) as response:
            raw = response.read()
            code = int(getattr(response, "status", 200))
    except HTTPError as exc:
        code = int(exc.code)
        raw = exc.read()
    try:
        decoded = json.loads(raw.decode("utf-8", errors="replace"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ApiRequestError(f"API returned non-JSON data (HTTP {code})", code) from exc
    if not isinstance(decoded, dict):
        raise ApiRequestError(f"API returned a non-object JSON body (HTTP {code})", code)
    return code, decoded


def guest_token(timeout: float, evidence: dict[str, Any]) -> str:
    endpoint = f"{API_ROOT}/guest/v2/token?{urlencode(API_QUERY)}"
    evidence.update({"method": "GET", "url": endpoint, "payload": None})
    try:
        code, body = request_json(endpoint, timeout=timeout)
    except ApiRequestError as exc:
        evidence.update({"http_code": exc.code, "error": str(exc)[:500]})
        raise RuntimeError(str(exc)) from exc
    evidence.update({"http_code": code, "response_sha256": response_digest(body)})
    token = str(((body.get("data") or {}).get("token")) or "").strip()
    if code < 200 or code >= 300 or not token:
        evidence["error"] = f"guest token failed: HTTP {code}"
        raise RuntimeError(evidence["error"])
    return token


def route_for(url: str, page: int) -> tuple[dict[str, Any], str]:
    parts = urlsplit(url)
    path = "/" + parts.path.strip("/")
    query = parse_qs(parts.query, keep_blank_values=True)
    if not re.match(r"^/(?:product-)?category/[^/?#]+(?:/[^/?#]+)?$", path, re.I):
        raise ValueError("this independent baseline currently accepts a SnappShop category URL")
    slugs = [p for p in path.split("/") if p]
    slug = slugs[1]
    slug2 = slugs[2] if len(slugs) > 2 else ""
    route = {
        "page_type": "category_brand" if slug2 else "category",
        "slug": slug,
        "slug_2": slug2,
        "skip": page - 1,
        "render": 4,
        "exclude_filters": True,
    }
    for key in ("sort", "brands", "colors"):
        if query.get(key):
            route[key] = query[key] if len(query[key]) > 1 else query[key][0]
    for key in ("is_available", "has_discount", "is_express"):
        if query.get(key, [""])[0] != "":
            value = query[key][0].lower()
            if value in {"1", "true", "yes", "on"}:
                route[key] = True
            elif value in {"0", "false", "no", "off"}:
                route[key] = False
    target_query = {k: v[-1] for k, v in query.items() if k != "page"}
    target_query["page"] = str(page)
    page_url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(target_query), ""))
    return route, page_url


def api_payload(route: dict[str, Any]) -> dict[str, Any]:
    payload = {
        "render": int(route["render"]),
        "skip": int(route["skip"]),
        "exclude_filters": True,
        "page_type": route["page_type"],
        "slug": route["slug"],
    }
    if route.get("slug_2"):
        payload["slug_2"] = route["slug_2"]
    if route.get("sort"):
        payload["sort"] = route["sort"]
    for key in ("is_available", "has_discount", "is_express"):
        if key == "is_available" and key in route:
            payload[key] = route[key]
        elif key in route and route[key] is True:
            payload[key] = True
    for key in ("brands", "colors"):
        if route.get(key):
            value = route[key]
            payload[key] = value if isinstance(value, list) else [value]
    return payload


def canonical_product_url(href: str, base: str) -> str:
    href = str(href or "").strip()
    if not href:
        return ""
    href = urljoin(base, href)
    parts = urlsplit(href)
    if not parts.netloc or parts.scheme.lower() not in {"http", "https"}:
        return ""
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path.rstrip("/"), "", ""))


def page_products(body: dict[str, Any], base_url: str) -> tuple[list[dict[str, str]], int, int, bool, int]:
    data = body.get("data") if isinstance(body.get("data"), dict) else body
    structure = data.get("structure") if isinstance(data.get("structure"), list) else []
    top_pager = data.get("pagination") if isinstance(data.get("pagination"), dict) else {}
    total_pages = int(top_pager.get("total_pages") or top_pager.get("last_page") or 0)
    api_total = int(
        top_pager.get("total")
        or top_pager.get("total_items")
        or data.get("total")
        or data.get("total_items")
        or 0
    )
    sections: list[dict[str, Any]] = []
    for section in structure:
        if not isinstance(section, dict):
            continue
        pager = section.get("pagination") if isinstance(section.get("pagination"), dict) else {}
        total_pages = max(total_pages, int(pager.get("total_pages") or pager.get("last_page") or 0))
        api_total = max(api_total, int(pager.get("total") or pager.get("total_items") or 0))
        if isinstance(section.get("items"), list):
            sections.insert(0, section) if section.get("section_type") == "plp" else sections.append(section)
    if not sections and isinstance(data.get("items"), list):
        sections = [{"section_type": "plp", "items": data["items"], "pagination": top_pager}]
    products: list[dict[str, str]] = []
    raw_rows = 0
    for section in sections:
        for item in section.get("items", []):
            if not isinstance(item, dict):
                continue
            raw_rows += 1
            href = str(item.get("href") or "").strip()
            product_id = str(item.get("product_id") or "").strip()
            if not href and product_id.isdigit():
                href = f"/product/snp-{product_id}"
            link = canonical_product_url(href, base_url)
            match = re.search(r"/product/(snp-\d+)", link, re.I)
            pid = match.group(1).lower() if match else product_id
            title = str(item.get("title") or item.get("fa_title") or "").strip()
            # Keep malformed rows in page-level evidence; the validity summary
            # makes them visible instead of silently dropping them.
            products.append({"id": pid, "url": link, "title": title[:220]})
        if products and section.get("section_type") == "plp":
            break
    return products, total_pages, raw_rows, bool(sections), api_total


def product_validity(rows: list[dict[str, str]]) -> dict[str, int]:
    """Report rows that have the minimum identity/title contract.

    The production PHP parser later applies its own price/detail rules; this
    independent baseline keeps malformed/identity-only rows visible instead of
    silently treating them as catalogue products.
    """
    valid = 0
    missing_title = 0
    missing_identity = 0
    invalid_url = 0
    for row in rows:
        title_ok = bool(row.get("title", "").strip())
        identity_ok = bool(row.get("id", "").strip() or row.get("url", "").strip())
        if not title_ok:
            missing_title += 1
        if not identity_ok:
            missing_identity += 1
        row_invalid = bool(row.get("url", "") and "/product/" not in row["url"])
        if row_invalid:
            invalid_url += 1
        if title_ok and identity_ok and not row_invalid:
            valid += 1
    return {
        "valid_rows": valid,
        "invalid_rows": max(0, len(rows) - valid),
        "missing_title": missing_title,
        "missing_identity": missing_identity,
        "invalid_url": invalid_url,
    }


def empty_result(url: str, max_pages: int, token_evidence: dict[str, Any], error: str = "") -> dict[str, Any]:
    return {
        "tool": "snappshop_independent_extract",
        "source_url": url,
        "max_pages": max_pages,
        "complete": False,
        "natural_end": False,
        "stop_reason": "token_error",
        "error": error,
        "token_request": token_evidence,
        "pages_attempted": 0,
        "unique_product_count": 0,
        "unique_id_count": 0,
        "unique_url_count": 0,
        "invalid_rows": 0,
        "unique_ids": [],
        "unique_urls": [],
        "pages": [],
        "resumable": True,
        "resume_from_page": 1,
    }


def extract(url: str, max_pages: int, timeout: float, pause: float) -> dict[str, Any]:
    token_evidence: dict[str, Any] = {}
    try:
        token = guest_token(timeout, token_evidence)
    except RuntimeError as exc:
        return empty_result(url, max_pages, token_evidence, str(exc))

    pages: list[dict[str, Any]] = []
    unique_products: dict[str, dict[str, str]] = {}
    unique_ids: dict[str, None] = {}
    unique_urls: dict[str, None] = {}
    stop_reason = ""
    natural_end = False
    endpoint = f"{API_ROOT}/landing/v2?{urlencode(API_QUERY)}"
    for page in range(1, max_pages + 1):
        route, page_url = route_for(url, page)
        payload = api_payload(route)
        started = time.time()
        try:
            code, body = request_json(endpoint, method="POST", payload=payload, token=token, timeout=timeout)
            digest = response_digest(body)
            page_record: dict[str, Any] = {
                "page": page,
                "requested_url": page_url,
                "api_url": endpoint,
                "method": "POST",
                "request_payload": payload,
                "http_code": code,
                "response_sha256": digest,
                "elapsed_ms": round((time.time() - started) * 1000),
            }
            if code < 200 or code >= 300:
                page_record.update({"error": f"HTTP {code}", "raw_rows": 0, "parsed_rows": 0,
                                    "validity": {"valid_rows": 0, "invalid_rows": 0}})
                pages.append(page_record)
                stop_reason = "http_error"
                break
            rows, total_pages, raw_rows, had_sections, api_total = page_products(body, page_url)
            page_record.update({
                "api_total_pages": total_pages,
                "api_total_items": api_total,
                "raw_rows": raw_rows,
                "parsed_rows": len(rows),
                "validity": product_validity(rows),
                "new_rows": 0,
                "rows": rows,
            })
            for row in rows:
                identity = row.get("id", "") or row.get("url", "")
                if row.get("id", ""):
                    before = len(unique_ids)
                    unique_ids[row["id"]] = None
                    if len(unique_ids) > before:
                        page_record["new_rows"] += 1
                if row.get("url", ""):
                    unique_urls[row["url"]] = None
                if identity:
                    unique_products.setdefault(identity, row)
            pages.append(page_record)
            if total_pages and page >= total_pages:
                stop_reason = "api_total_pages"
                natural_end = True
                break
            if not rows and raw_rows == 0:
                if total_pages and page >= total_pages:
                    stop_reason = "api_empty_after_total"
                    natural_end = True
                else:
                    stop_reason = "empty_before_api_total"
                break
        except ApiRequestError as exc:
            pages.append({
                "page": page, "requested_url": page_url, "api_url": endpoint,
                "method": "POST", "request_payload": payload,
                "http_code": exc.code, "error": str(exc)[:500],
                "elapsed_ms": round((time.time() - started) * 1000),
            })
            stop_reason = "request_error"
            break
        except Exception as exc:  # retain the attempted page as evidence
            pages.append({
                "page": page, "requested_url": page_url, "api_url": endpoint,
                "method": "POST", "request_payload": payload,
                "http_code": 0, "error": str(exc)[:500],
                "elapsed_ms": round((time.time() - started) * 1000),
            })
            stop_reason = "request_error"
            break
        if pause > 0:
            time.sleep(pause)
    if not stop_reason:
        stop_reason = "max_pages_reached"
    invalid_rows = sum(int((page.get("validity") or {}).get("invalid_rows", 0)) for page in pages)
    complete = bool(natural_end)
    return {
        "tool": "snappshop_independent_extract",
        "source_url": url,
        "api_root": API_ROOT,
        "api_endpoint": endpoint,
        "api_query": API_QUERY,
        "max_pages": max_pages,
        "complete": complete,
        "natural_end": natural_end,
        "stop_reason": stop_reason,
        "error": "",
        "token_request": token_evidence,
        "pages_attempted": len(pages),
        "unique_product_count": len(unique_products),
        "unique_id_count": len(unique_ids),
        "unique_url_count": len(unique_urls),
        "invalid_rows": invalid_rows,
        "unique_ids": list(unique_ids),
        "unique_urls": list(unique_urls),
        "pages": pages,
        "resumable": not complete,
        "resume_from_page": len(pages) + 1 if not complete else None,
        "resume_url": route_for(url, len(pages) + 1)[1] if not complete else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="SnappShop category URL")
    parser.add_argument("--pages", type=int, default=84, help="maximum pages to attempt")
    parser.add_argument("--timeout", type=float, default=25.0)
    parser.add_argument("--pause", type=float, default=0.25)
    parser.add_argument("--output", help="write JSON to this path as well as stdout")
    args = parser.parse_args()
    if args.pages < 1:
        parser.error("--pages must be at least 1")
    result = extract(args.url, args.pages, args.timeout, args.pause)
    encoded = json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True)
    print(encoded)
    if args.output:
        with open(args.output, "w", encoding="utf-8") as handle:
            handle.write(encoded + "\n")
    return 0 if result["complete"] else 2


if __name__ == "__main__":
    sys.exit(main())
