import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from normalize_vn import normalize_text, number_to_words, split_sentences


def test_basic_numbers():
    assert number_to_words(0) == "không"
    assert number_to_words(5) == "năm"
    assert number_to_words(10) == "mười"
    assert number_to_words(15) == "mười lăm"
    assert number_to_words(21) == "hai mươi mốt"
    assert number_to_words(24) == "hai mươi tư"
    assert number_to_words(25) == "hai mươi lăm"
    assert number_to_words(105) == "một trăm lẻ năm"
    assert number_to_words(1975) == "một nghìn chín trăm bảy mươi lăm"
    assert number_to_words(1005) == "một nghìn không trăm lẻ năm"
    assert number_to_words(2_000_000) == "hai triệu"
    assert number_to_words(-3) == "âm ba"


def test_normalize_sentence_with_year():
    out = normalize_text("Vào năm 1975, ông rời quê.")
    assert "1975" not in out
    assert "một nghìn chín trăm bảy mươi lăm" in out


def test_percent_and_currency():
    out = normalize_text("Giá tăng 45% lên 5000đ.")
    assert "bốn mươi lăm phần trăm" in out
    assert "năm nghìn đồng" in out


def test_thousand_separators():
    out = normalize_text("Dân số 1.500.000 người.")
    assert "một triệu năm trăm nghìn" in out


def test_decimal_comma():
    out = normalize_text("Tăng trưởng 3,5 lần.")
    assert "ba phẩy năm" in out


def test_abbreviations():
    out = normalize_text("UBND TP.HCM cách HN 1700 km.")
    assert "ủy ban nhân dân" in out
    assert "thành phố Hồ Chí Minh" in out
    assert "Hà Nội" in out
    assert "ki lô mét" in out


def test_time():
    out = normalize_text("Hẹn lúc 9h30 sáng.")
    assert "chín giờ ba mươi" in out


def test_temperature():
    out = normalize_text("Nóng tới 39°C.")
    assert "ba mươi chín" in out
    assert "độ C" in out


def test_split_sentences():
    script = "Câu một. Câu hai! Câu ba?  Câu bốn..."
    assert split_sentences(script) == ["Câu một.", "Câu hai!", "Câu ba?", "Câu bốn..."]


def test_split_empty():
    assert split_sentences("   ") == []
