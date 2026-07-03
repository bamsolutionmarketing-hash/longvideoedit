"""Vietnamese text normalization before TTS synthesis.

Numbers -> words, common abbreviations, units, currency, percent.
Goal: the model never sees digits or abbreviations it might misread.
"""

from __future__ import annotations

import re

_DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]


def _three_digits(n: int, force_hundreds: bool) -> str:
    """Read a 0..999 group. force_hundreds=True when the group follows a
    higher group (1005 -> 'một nghìn không trăm lẻ năm')."""
    hundreds, rest = divmod(n, 100)
    tens, units = divmod(rest, 10)
    parts: list[str] = []

    if hundreds > 0:
        parts.append(f"{_DIGITS[hundreds]} trăm")
    elif force_hundreds and rest > 0:
        parts.append("không trăm")

    if tens == 0:
        if units > 0:
            if hundreds > 0 or force_hundreds:
                parts.append("lẻ")
            parts.append(_DIGITS[units])
    elif tens == 1:
        parts.append("mười")
        if units == 5:
            parts.append("lăm")
        elif units > 0:
            parts.append(_DIGITS[units])
    else:
        parts.append(f"{_DIGITS[tens]} mươi")
        if units == 1:
            parts.append("mốt")
        elif units == 4:
            parts.append("tư")
        elif units == 5:
            parts.append("lăm")
        elif units > 0:
            parts.append(_DIGITS[units])

    return " ".join(parts)


_SCALES = ["", " nghìn", " triệu", " tỷ", " nghìn tỷ", " triệu tỷ"]


def number_to_words(num: int) -> str:
    if num == 0:
        return "không"
    if num < 0:
        return "âm " + number_to_words(-num)

    groups: list[int] = []
    while num > 0:
        groups.append(num % 1000)
        num //= 1000

    parts: list[str] = []
    for i in range(len(groups) - 1, -1, -1):
        g = groups[i]
        if g == 0:
            continue
        force = i < len(groups) - 1  # not the leading group
        parts.append(_three_digits(g, force_hundreds=force) + _SCALES[i])
    return " ".join(parts)


def _read_number_token(token: str) -> str:
    """'12.345,67' / '12345.67' / '1234' -> words. Handles VN and EN separators."""
    token = token.strip()
    # VN style: dots as thousand separators, comma as decimal
    if re.fullmatch(r"\d{1,3}(\.\d{3})+(,\d+)?", token):
        token = token.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?", token):
        token = token.replace(",", "")
    else:
        token = token.replace(",", ".")

    if "." in token:
        int_part, dec_part = token.split(".", 1)
        words = number_to_words(int(int_part or "0")) + " phẩy"
        for d in dec_part:
            if d.isdigit():
                words += " " + _DIGITS[int(d)]
        return words
    return number_to_words(int(token))


# Longest-match-first replacement table. Word-boundary aware where sensible.
_ABBREVIATIONS: list[tuple[str, str]] = [
    (r"TP\.?\s*HCM", "thành phố Hồ Chí Minh"),
    (r"TPHCM", "thành phố Hồ Chí Minh"),
    (r"\bTP\.\s*", "thành phố "),
    (r"\bUBND\b", "ủy ban nhân dân"),
    (r"\bTHPT\b", "trung học phổ thông"),
    (r"\bTHCS\b", "trung học cơ sở"),
    (r"\bVN\b", "Việt Nam"),
    (r"\bHN\b", "Hà Nội"),
    (r"\bVNĐ\b|\bVND\b", "đồng"),
    (r"\bUSD\b", "đô la"),
    (r"°C\b", " độ C"),
    (r"\bkm/h\b", "ki lô mét trên giờ"),
    (r"\bkm2\b|\bkm²\b", "ki lô mét vuông"),
    (r"\bm2\b|\bm²\b", "mét vuông"),
    (r"\bkm\b", "ki lô mét"),
    (r"\bkg\b", "ki lô gam"),
    (r"\bcm\b", "xen ti mét"),
    (r"\bmm\b", "mi li mét"),
]

_NUMBER_RE = re.compile(r"\d[\d.,]*\d|\d")
_TIME_RE = re.compile(r"\b(\d{1,2})h(\d{2})?\b")
_PERCENT_RE = re.compile(r"([\d.,]+)\s*%")


def normalize_text(text: str) -> str:
    """Full normalization pipeline for one cue's text."""
    t = text

    # Unify punctuation the model may choke on
    t = t.replace("“", '"').replace("”", '"')
    t = t.replace("‘", "'").replace("’", "'")
    t = t.replace("–", "-").replace("—", "-")
    t = t.replace("…", "...")

    # Times: 9h30 -> 9 giờ 30 (numbers expanded below)
    t = _TIME_RE.sub(lambda m: f"{m.group(1)} giờ {m.group(2)}" if m.group(2) else f"{m.group(1)} giờ", t)

    # Percent before generic numbers: 45% -> 45 phần trăm
    t = _PERCENT_RE.sub(lambda m: f"{m.group(1)} phần trăm", t)

    # Currency suffix: 5000đ -> 5000 đồng
    t = re.sub(r"(\d)\s*đ\b", r"\1 đồng", t)

    for pattern, repl in _ABBREVIATIONS:
        t = re.sub(pattern, repl, t)

    # Digits -> words
    t = _NUMBER_RE.sub(lambda m: _read_number_token(m.group(0)), t)

    # Whitespace cleanup
    t = re.sub(r"\s+", " ", t).strip()
    return t


def split_sentences(script: str) -> list[str]:
    """Split a script into cue-sized sentences (1 cue = 1 sentence).

    Mirrors app/lib/split.ts — keep the two in sync.
    """
    text = re.sub(r"\s+", " ", script.strip())
    if not text:
        return []
    # Split on sentence-final punctuation followed by space + capital/quote/digit,
    # and on newlines (already collapsed) — keep the punctuation.
    parts = re.split(r"(?<=[.!?…])\s+", text)
    return [p.strip() for p in parts if p.strip()]
