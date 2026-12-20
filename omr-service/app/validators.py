from typing import Literal

AllowedFileKind = Literal["jpeg", "png", "pdf"]

JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
PDF_MAGIC = b"%PDF-"

ALLOWED_CONTENT_TYPES = {
    "image/jpeg",
    "image/jpg",
    "image/png",
    "application/pdf",
}


def detect_file_magic(data: bytes) -> AllowedFileKind | None:
    """Verify actual file type from magic bytes — never trust extensions or Content-Type."""
    if len(data) >= 8 and data.startswith(PNG_MAGIC):
        return "png"
    if len(data) >= 3 and data.startswith(JPEG_MAGIC):
        return "jpeg"
    if len(data) >= 5 and data.startswith(PDF_MAGIC):
        return "pdf"
    return None
