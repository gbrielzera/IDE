"""Máscaras de texto: `#` dígito, `A` letra, `*` letra ou dígito; qualquer outro caractere é fixo.

Mesma lógica de src/renderer/src/components/mask.ts (os dois são testados com tests/fixtures/mask_vectors.json).
"""

from __future__ import annotations

_SLOTS = {"#", "A", "*"}
MAX_MASK_CHARS = 100


def _accepts(slot: str, ch: str) -> bool:
    if slot == "#":
        return ch.isascii() and ch.isdigit()
    if slot == "A":
        return ch.isalpha()
    return ch.isalnum()  # "*"


def format_value(mask: str, text: str) -> str:
    """Aplica a máscara ao texto (que pode ter só os caracteres úteis ou já vir formatado)."""
    if not mask:
        return text
    mask = mask[:MAX_MASK_CHARS]
    out: list[tuple[str, bool]] = []  # (caractere, é um caractere útil?)
    i = 0
    for m in mask:
        if m in _SLOTS:
            while i < len(text) and not _accepts(m, text[i]):
                i += 1
            if i >= len(text):
                break
            out.append((text[i], True))
            i += 1
        else:
            out.append((m, False))
    # Símbolos fixos soltos no fim só aparecem quando vem o próximo caractere.
    while out and not out[-1][1]:
        out.pop()
    return "".join(ch for ch, _ in out)


def raw_value(mask: str, text: str) -> str:
    """O valor sem os símbolos fixos da máscara."""
    if not mask:
        return text
    mask = mask[:MAX_MASK_CHARS]
    formatted = format_value(mask, text)
    return "".join(ch for m, ch in zip(mask, formatted) if m in _SLOTS)


def is_complete(mask: str, text: str) -> bool:
    """True se todas as posições úteis da máscara estão preenchidas."""
    if not mask:
        return True
    mask = mask[:MAX_MASK_CHARS]
    return len(raw_value(mask, text)) == sum(1 for m in mask if m in _SLOTS)
